from rest_framework import serializers

class PredictSerializer(serializers.Serializer):
    # location_id ab optional hai, default 'Live Location' rahega
    location_id = serializers.CharField(max_length=80, required=False, default='Live Location')
    latitude = serializers.FloatField(min_value=-90, max_value=90)
    longitude = serializers.FloatField(min_value=-180, max_value=180)
    weather = serializers.DictField()

    def validate(self, data):
        # Humne yahan se purana location check hata diya hai
        required = {
            'temperature_c': (-60, 60),
            'relative_humidity': (0, 100),
            'wind_speed_kmh': (0, 300),
            'rain_24h_mm': (0, 1000)
        }
        w = data['weather']
        for key, (lo, hi) in required.items():
            if key not in w:
                raise serializers.ValidationError({'weather': f'Missing {key}.'})
            try:
                v = float(w[key])
            except (TypeError, ValueError):
                raise serializers.ValidationError({'weather': f'{key} must be numeric.'})
            if not lo <= v <= hi:
                raise serializers.ValidationError({'weather': f'{key} outside accepted range {lo} to {hi}.'})
        return data