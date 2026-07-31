from django.core.management.base import BaseCommand

from agentBuilder.models import NodeTypeDefinition
from agentBuilder.services.node_registry import NODE_REGISTRY


class Command(BaseCommand):
    help = 'Populate NodeTypeDefinition table from the default node registry.'

    def handle(self, *args, **options):
        created_count = 0
        updated_count = 0

        for node_type, definition in NODE_REGISTRY.items():
            obj, created = NodeTypeDefinition.objects.update_or_create(
                type=node_type,
                defaults={
                    'label': definition['label'],
                    'icon': definition.get('icon', ''),
                    'color': definition.get('color', ''),
                    'description': definition.get('description', ''),
                    'default_name_prefix': definition.get('defaultNamePrefix', ''),
                    'default_config': definition.get('defaultConfig', {}),
                    'handles': definition.get('handles', {}),
                    'form_schema': definition.get('formSchema', {'sections': definition.get('formSections', [])}),
                    'output_schema': definition.get('outputSchema', {}),
                    'validation_schema': {'rules': definition.get('validationRules', [])},
                    'sort_order': definition.get('sortOrder', 0),
                    'is_active': True,
                },
            )
            if created:
                created_count += 1
            else:
                updated_count += 1

        self.stdout.write(
            self.style.SUCCESS(
                f'Node registry seeded: {created_count} created, {updated_count} updated '
                f'({len(NODE_REGISTRY)} total node types).'
            )
        )
