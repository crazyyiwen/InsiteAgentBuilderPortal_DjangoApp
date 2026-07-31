"""
embedding_service.py — Generate and store semantic embeddings via AWS Bedrock Cohere Embed v3.
"""
import asyncio
import json
import logging
import os

from django.utils import timezone

logger = logging.getLogger(__name__)

_MODEL_ID = 'cohere.embed-english-v3'


def build_embedding_text(agent) -> str:
    """Concatenate workflow metadata into a single document string for embedding."""
    domain_labels = {'energy': 'Energy', 'facilities': 'Facilities', 'risk': 'Risk'}
    parts = [f"Workflow: {agent.display_name or agent.name}"]
    if agent.description:
        parts.append(f"Description: {agent.description}")
    if agent.semantic_domain:
        parts.append(f"Domain: {domain_labels.get(agent.semantic_domain, agent.semantic_domain)}")
    if agent.semantic_keywords:
        parts.append(f"Keywords: {agent.semantic_keywords}")
    if agent.semantic_use_cases:
        parts.append(f"Use cases: {agent.semantic_use_cases}")
    if agent.nodes:
        node_types = sorted({n.get('type', '') for n in agent.nodes if n.get('type')})
        if node_types:
            parts.append(f"Node types: {', '.join(node_types)}")
    return '\n'.join(parts)


def _invoke_bedrock(text: str) -> list:
    """Blocking boto3 call — run via asyncio.to_thread."""
    try:
        import boto3
    except ImportError as exc:
        raise RuntimeError(
            "boto3 is required for embedding generation. Run: pip install boto3"
        ) from exc

    region = (
        os.environ.get('AWS_BEDROCK_REGION')
        or os.environ.get('AWS_DEFAULT_REGION', 'us-east-1')
    )
    client = boto3.client('bedrock-runtime', region_name=region)

    body = json.dumps({
        'texts': [text],
        'input_type': 'search_document',
        'truncate': 'END',
    })

    response = client.invoke_model(
        modelId=_MODEL_ID,
        body=body,
        contentType='application/json',
        accept='application/json',
    )

    result = json.loads(response['body'].read())
    embeddings = result.get('embeddings')
    if not embeddings or not embeddings[0]:
        raise RuntimeError(f"Unexpected Bedrock response shape: {result}")
    return embeddings[0]


async def generate_embedding(text: str) -> list:
    """Call AWS Bedrock Cohere Embed v3 and return a 1024-dimensional float vector."""
    return await asyncio.to_thread(_invoke_bedrock, text)


async def embed_and_store(agent) -> dict:
    """Build embedding text, generate vector via Bedrock, and persist to the DB."""
    text   = build_embedding_text(agent)
    vector = await generate_embedding(text)

    agent.embedding_vector     = vector
    agent.embedding_text       = text
    agent.embedding_updated_at = timezone.now()
    await agent.asave(update_fields=['embedding_vector', 'embedding_text', 'embedding_updated_at'])

    logger.info(
        "Embedded workflow %s — %d dimensions, text_length=%d",
        agent.agentic_workflow_id,
        len(vector),
        len(text),
    )
    return {'dimensions': len(vector), 'text_length': len(text)}
