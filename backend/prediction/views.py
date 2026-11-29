from rest_framework.decorators import api_view
from rest_framework.response import Response
from rest_framework import status
from rest_framework.permissions import IsAdminUser
from rest_framework.decorators import permission_classes
from django.db.models import Count
from django.utils import timezone
from datetime import timedelta
from urllib.request import urlopen
import json

from .models import FireAlert
from .services import location_service as loc
from .services.weather_service import get_weather
from .services.fire_data_service import get_fires
from .services.prediction_service import assess, model_info
from .serializers import PredictSerializer

@api_view(['GET'])
def countries(r): return Response(loc.COUNTRIES)

@api_view(['GET'])
def states(r):
    cid = r.query_params.get('country_id')
    return Response(loc.children(loc.STATES, 'country_id', cid) if cid else [])

@api_view(['GET'])
def districts(r):
    sid = r.query_params.get('state_id')
    return Response(loc.children(loc.DISTRICTS, 'state_id', sid) if sid else [])

@api_view(['GET'])
def areas(r):
    did = r.query_params.get('district_id')
    # Yahan humne district ke naam se ek area bana diya taaki crash na ho
    if not did:
        return Response([])
    return Response([{
        'id': f"{did}_area", 
        'name': f"{did} Forest Area",
        'latitude': 21.1458, 
        'longitude': 79.0882
    }])

# NAYA FUNCTION: District ke saare areas ka real risk calculate karega
@api_view(['GET'])
def district_heatmap(r):
    did = r.query_params.get('district_id')
    if not did:
        return Response({'detail': 'district_id is required'}, status=400)
        
    area_list = loc.children(loc.AREAS, 'district_id', did)
    if not area_list:
        return Response([])

    results = []
    for area in area_list:
        try:
            lat = area['latitude']
            lon = area['longitude']
            weather_data = get_weather(lat, lon)
            
            payload = {
                'weather': weather_data,
                'latitude': lat,
                'longitude': lon,
                'location_id': area['name']
            }
            assessment = assess(payload)
            
            results.append({
                'name': area['name'],
                'latitude': lat,
                'longitude': lon,
                'risk_score': assessment['risk_score'],
                'risk_category': assessment['risk_category']
            })
        except Exception as e:
            print(f"Error fetching data for {area['name']}: {e}")
            continue
            
    return Response(results)

@api_view(['GET'])
def weather(r):
    try:
        lat = float(r.query_params['latitude'])
        lon = float(r.query_params['longitude'])
    except (KeyError, ValueError):
        return Response({'detail': 'Valid latitude and longitude are required.'}, status=400)
    
    if not -90 <= lat <= 90 or not -180 <= lon <= 180:
        return Response({'detail': 'Coordinates out of range.'}, status=400)
        
    try:
        return Response(get_weather(lat, lon))
    except Exception as e:
        return Response({'detail': f'Weather provider unavailable: {str(e)[:160]}'}, status=503)

@api_view(['GET'])
def fires(r):
    try:
        bbox = [float(x) for x in r.query_params['bbox'].split(',')]
        if len(bbox) != 4 or not(-180 <= bbox[0] <= 180 and -180 <= bbox[2] <= 180 and -90 <= bbox[1] <= 90 and -90 <= bbox[3] <= 90 and bbox[0] < bbox[2] and bbox[1] < bbox[3]):
            raise ValueError()
    except Exception:
        return Response({'detail': 'bbox must be west,south,east,north within valid coordinate ranges.'}, status=400)
    
    data = get_fires(bbox)
    if data.get('available'):
        for fire in data.get('detections', []):
            confidence = str(fire.get('confidence') or '').lower()
            frp = fire.get('frp_mw') or 0
            severity = 'critical' if frp >= 50 or confidence in ('high', 'h') else 'high' if frp >= 15 or confidence in ('nominal', 'n') else 'moderate'
            fingerprint = fire.get('id', '')[:180]
            if fingerprint:
                FireAlert.objects.get_or_create(fingerprint=fingerprint, defaults={'severity': severity, 'title': f'Satellite fire detection · {severity.title()}', 'message': 'NASA FIRMS reported an active-fire thermal anomaly. Verify on the map and with local forest authorities.', 'latitude': fire['latitude'], 'longitude': fire['longitude'], 'confidence': str(fire.get('confidence') or ''), 'frp_mw': fire.get('frp_mw'), 'observed_at': fire.get('acq_datetime', ''), 'source': fire.get('source', 'NASA FIRMS')})
    return Response(data)

@api_view(['POST'])
def predict_view(r):
    serializer = PredictSerializer(data=r.data)
    if not serializer.is_valid():
        return Response(serializer.errors, status=400)
    try:
        return Response(assess(serializer.validated_data))
    except Exception as e:
        return Response({'detail': str(e)}, status=503)

@api_view(['POST'])
def predict_by_location(r):
    try:
        lat = r.data.get('latitude')
        lon = r.data.get('longitude')
        
        if not lat or not lon:
            return Response({'detail': 'Latitude and longitude are required.'}, status=400)
            
        weather_data = get_weather(float(lat), float(lon))
        
        state_name = "India"
        district_name = "Live Location"
        try:
            geo_url = f"https://nominatim.openstreetmap.org/reverse?format=json&lat={lat}&lon={lon}&zoom=10"
            req = urlopen(geo_url, timeout=5)
            geo_res = json.loads(req.read().decode())
            address = geo_res.get('address', {})
            state_name = address.get('state', 'India')
            district_name = address.get('county', '') or address.get('city', 'Live Location')
        except Exception as geo_err:
            print(f"Geocoding failed: {geo_err}")
        
        payload = {
            'weather': weather_data,
            'latitude': lat,
            'longitude': lon,
            'location_id': 'User GPS Location'
        }
        
        result = assess(payload)
        result['detected_state'] = state_name
        result['detected_district'] = district_name
        
        return Response(result)
    except Exception as e:
        return Response({'detail': f'Prediction failed: {str(e)}'}, status=500)

@api_view(['GET'])
def model_view(r): return Response(model_info())

@api_view(['GET'])
def alerts(r):
    qs = FireAlert.objects.all()[:100]
    return Response([{'id': a.id, 'severity': a.severity, 'title': a.title, 'message': a.message, 'latitude': a.latitude, 'longitude': a.longitude, 'source': a.source, 'confidence': a.confidence, 'frp_mw': a.frp_mw, 'observed_at': a.observed_at, 'created_at': a.created_at.isoformat(), 'acknowledged': a.acknowledged} for a in qs])

@api_view(['GET'])
@permission_classes([IsAdminUser])
def admin_overview(r):
    since = timezone.now() - timedelta(days=7)
    qs = FireAlert.objects.filter(created_at__gte=since)
    return Response({'alerts_7d': qs.count(), 'unacknowledged': FireAlert.objects.filter(acknowledged=False).count(), 'by_severity': list(qs.values('severity').annotate(count=Count('id')).order_by('severity')), 'recent_alerts': list(qs.values('id', 'title', 'severity', 'created_at', 'acknowledged')[:10]), 'admin_url': '/admin/'})

@api_view(['POST'])
@permission_classes([IsAdminUser])
def acknowledge_alert(r, alert_id):
    try:
        a = FireAlert.objects.get(pk=alert_id)
    except FireAlert.DoesNotExist:
        return Response({'detail': 'Alert not found.'}, status=404)
    a.acknowledged = True
    a.save(update_fields=['acknowledged'])
    return Response({'id': a.id, 'acknowledged': True})