from django.urls import path
from . import views

urlpatterns = [
    path('locations/countries/', views.countries, name='countries'),
    path('locations/states/', views.states, name='states'),
    path('locations/districts/', views.districts, name='districts'),
    path('locations/areas/', views.areas, name='areas'),
    path('locations/heatmap/', views.district_heatmap, name='district_heatmap'),
    path('weather/', views.weather, name='weather'),
    path('fires/', views.fires, name='fires'),
    path('predict/', views.predict_view, name='predict'),
    path('predict-location/', views.predict_by_location, name='predict_by_location'),
    path('model-info/', views.model_view, name='model_info'),
    path('alerts/', views.alerts, name='alerts'),
    path('admin/overview/', views.admin_overview, name='admin_overview'),
    path('admin/alerts/<int:alert_id>/acknowledge/', views.acknowledge_alert, name='acknowledge_alert'),
]