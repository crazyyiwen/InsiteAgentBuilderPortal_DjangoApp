from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('agentBuilder', '0002_agentworkflow_semantic_search'),
    ]

    operations = [
        migrations.AddField(
            model_name='agentworkflow',
            name='embedding_vector',
            field=models.JSONField(blank=True, null=True),
        ),
        migrations.AddField(
            model_name='agentworkflow',
            name='embedding_text',
            field=models.TextField(blank=True, default=''),
        ),
        migrations.AddField(
            model_name='agentworkflow',
            name='embedding_updated_at',
            field=models.DateTimeField(blank=True, null=True),
        ),
    ]
