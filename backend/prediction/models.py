from django.db import models

class FireAlert(models.Model):
    SEVERITY = [('low','Low'),('moderate','Moderate'),('high','High'),('critical','Critical')]
    fingerprint = models.CharField(max_length=180, unique=True)
    severity = models.CharField(max_length=12, choices=SEVERITY, default='moderate')
    title = models.CharField(max_length=180)
    message = models.TextField()
    latitude = models.FloatField()
    longitude = models.FloatField()
    source = models.CharField(max_length=40, default='NASA FIRMS')
    confidence = models.CharField(max_length=30, blank=True)
    frp_mw = models.FloatField(null=True, blank=True)
    observed_at = models.CharField(max_length=80, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    acknowledged = models.BooleanField(default=False)
    class Meta:
        ordering = ['-created_at']
    def __str__(self): return f'{self.severity.upper()} · {self.title}'
