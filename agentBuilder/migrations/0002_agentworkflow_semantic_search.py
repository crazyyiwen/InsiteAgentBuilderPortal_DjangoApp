from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('agentBuilder', '0001_initial'),
    ]

    operations = [
        migrations.AddField(
            model_name='agentworkflow',
            name='semantic_search_enabled',
            field=models.BooleanField(default=False),
        ),
        migrations.AddField(
            model_name='agentworkflow',
            name='semantic_domain',
            field=models.CharField(blank=True, default='', max_length=100),
        ),
        migrations.AddField(
            model_name='agentworkflow',
            name='semantic_keywords',
            field=models.TextField(blank=True, default=''),
        ),
        migrations.AddField(
            model_name='agentworkflow',
            name='semantic_use_cases',
            field=models.TextField(blank=True, default=''),
        ),
    ]
