from django.test import TestCase
from rest_framework.test import APIClient
class ApiTests(TestCase):
 def setUp(self):self.client=APIClient()
 def test_location_cascade(self):
  self.assertEqual(self.client.get('/api/locations/countries/').status_code,200)
  self.assertEqual(len(self.client.get('/api/locations/states/',{'country_id':'IN'}).data),36)
  self.assertEqual(self.client.get('/api/locations/states/',{'country_id':'US'}).data,[])
  self.assertEqual(len(self.client.get('/api/locations/areas/',{'district_id':'IN-UK-D27'}).data),1)
 def test_invalid_weather_coordinates(self):self.assertEqual(self.client.get('/api/weather/',{'latitude':999,'longitude':0}).status_code,400)
 def test_invalid_location_prediction(self):
  r=self.client.post('/api/predict/',{'location_id':'fake','latitude':0,'longitude':0,'weather':{}},format='json');self.assertEqual(r.status_code,400)
 def test_fire_missing_bbox(self):self.assertEqual(self.client.get('/api/fires/').status_code,400)

from unittest.mock import patch, Mock
from prediction.services.fire_data_service import get_fires

class FirmsServiceTests(TestCase):
    @patch.dict('os.environ', {'NASA_FIRMS_MAP_KEY': ''})
    def test_missing_key_is_unavailable_not_zero(self):
        result = get_fires([78, 29, 79, 31])
        self.assertFalse(result['available'])
        self.assertIsNone(result['count'])
        self.assertIsNone(result['detections'])

    @patch.dict('os.environ', {'NASA_FIRMS_MAP_KEY': 'test-key', 'FIRMS_SOURCE': 'VIIRS_NOAA20_NRT'})
    @patch('prediction.services.fire_data_service.cache.get', return_value=None)
    @patch('prediction.services.fire_data_service.cache.set')
    @patch('prediction.services.fire_data_service.requests.get')
    def test_parses_real_provider_csv_shape(self, mock_get, _cache_set, _cache_get):
        response = Mock()
        response.status_code = 200
        response.text = 'latitude,longitude,bright_ti4,scan,track,acq_date,acq_time,satellite,instrument,confidence,version,bright_ti5,frp,daynight\n30.5,78.5,320,0.4,0.5,2026-11-02,0912,N20,VIIRS,nominal,2.0,290,12.4,D\n'
        response.raise_for_status.return_value = None
        mock_get.return_value = response
        result = get_fires([78, 30, 79, 31])
        self.assertTrue(result['available'])
        self.assertEqual(result['count'], 1)
        self.assertEqual(result['detections'][0]['confidence'], 'nominal')
        self.assertEqual(result['detections'][0]['frp_mw'], 12.4)

    @patch.dict('os.environ', {'NASA_FIRMS_MAP_KEY': 'test-key', 'FIRMS_SOURCE': 'VIIRS_NOAA20_NRT'})
    @patch('prediction.services.fire_data_service.cache.get', return_value=None)
    @patch('prediction.services.fire_data_service.requests.get')
    def test_provider_auth_failure_does_not_leak_key(self, mock_get, _cache_get):
        response = Mock(status_code=401)
        mock_get.return_value = response
        result = get_fires([78, 30, 79, 31])
        self.assertFalse(result['available'])
        self.assertNotIn('test-key', result['message'])
