from .constants import GlobalLocalizationKey


def get_global_localization_key(request):
    return {
        "GLOBAL_LOCALIZATION_KEY": {
            item.name: item.value for item in GlobalLocalizationKey
        }
    }