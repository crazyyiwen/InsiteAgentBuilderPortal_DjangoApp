from django.urls import include, path
from django.conf import settings
from django.contrib.staticfiles.urls import staticfiles_urlpatterns

urlpatterns = [
    path('agent-workflow-builder/', include('agentBuilder.urls')),
]

if settings.DEBUG:
    urlpatterns += staticfiles_urlpatterns()
