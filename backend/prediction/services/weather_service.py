import requests
from django.core.cache import cache
BASE='https://api.open-meteo.com/v1/forecast'
def get_weather(lat,lon):
 key=f'weather:{lat:.3f}:{lon:.3f}';cached=cache.get(key)
 if cached:return cached
 params={'latitude':lat,'longitude':lon,'current':'temperature_2m,relative_humidity_2m,wind_speed_10m','hourly':'temperature_2m,precipitation','past_days':1,'forecast_days':2,'timezone':'auto'}
 response=requests.get(BASE,params=params,timeout=10);response.raise_for_status();data=response.json();current=data.get('current',{});hourly=data.get('hourly',{});times=hourly.get('time',[]);rain=hourly.get('precipitation',[])
 # Open-Meteo hourly precipitation includes past and forecast; sum only timestamps in the previous 24h.
 from datetime import datetime,timedelta
 now=datetime.fromisoformat(current['time']);cut=now-timedelta(hours=24);rain24=sum(v or 0 for t,v in zip(times,rain) if cut<=datetime.fromisoformat(t)<=now)
 result={'temperature_c':current.get('temperature_2m'),'relative_humidity':current.get('relative_humidity_2m'),'wind_speed_kmh':current.get('wind_speed_10m'),'rain_24h_mm':round(rain24,1),'source':'Open-Meteo','observed_at':current.get('time'),'hourly':[{'time':t,'temperature_2m':v,'precipitation':p} for t,v,p in zip(times,hourly.get('temperature_2m',[]),rain) if t>=current.get('time','')][:24]}
 cache.set(key,result,600);return result
