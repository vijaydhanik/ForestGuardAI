from django.contrib import admin
from .models import FireAlert
@admin.register(FireAlert)
class FireAlertAdmin(admin.ModelAdmin):
    list_display = ('title','severity','source','latitude','longitude','created_at','acknowledged')
    list_filter = ('severity','source','acknowledged','created_at')
    search_fields = ('title','message','fingerprint')
    readonly_fields = ('fingerprint','created_at')
    actions = ['mark_acknowledged']
    @admin.action(description='Mark selected alerts as acknowledged')
    def mark_acknowledged(self, request, queryset): queryset.update(acknowledged=True)
