from enum import Enum


class GlobalLocalizationKey(str, Enum):
    WORKFLOW_BUILDER = "InSite Agent Workflow Builder"
    AGENT_LIBRARY = "Agent Library"
    NODE_PROPERTIES = "Node Properties"
    RELATIONSHIP_MAP = "Relationship Map"
    VALIDATION_RESULT = "Validation Result"