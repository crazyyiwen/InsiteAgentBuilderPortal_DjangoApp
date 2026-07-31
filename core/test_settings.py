"""
Test settings — overrides the default DATABASES to use SQLite in-memory.
Use: python manage.py test --settings=core.test_settings agentBuilder
"""
from core.settings import *  # noqa: F401, F403

DATABASES = {
    'default': {
        'ENGINE': 'django.db.backends.sqlite3',
        'NAME': ':memory:',
    }
}
