from __future__ import annotations

import base64
from uuid import uuid4


def make_provenance() -> dict[str, str]:
    return {
        "tenant_id": str(uuid4()),
        "course_id": str(uuid4()),
        "module_id": str(uuid4()),
        "lecture_id": str(uuid4()),
        "source_type": "lecture_transcript",
        "classification": "synthetic",
        "source_title": "Synthetic HTTP fundamentals lecture",
    }


def test_private_synthetic_ingestion_prepares_chunks_without_returning_content(client, service_token):
    source = (
        "WEBVTT\n\n"
        "00:00:01.000 --> 00:00:05.000\n"
        "HTTP requests have methods, targets and headers.\n\n"
        "00:00:06.000 --> 00:00:10.000\n"
        "Responses contain status codes and headers.\n"
    ).encode("utf-8")
    response = client.post(
        "/_internal/v1/ai/ingestion/prepare",
        headers={"X-Internal-Service-Token": service_token},
        json={
            "file_name": "synthetic-lecture.vtt",
            "source_bytes_base64": base64.b64encode(source).decode("ascii"),
            "provenance": make_provenance(),
        },
    )

    assert response.status_code == 200
    result = response.json()
    assert result["job_id"].startswith("aiingest_")
    assert len(result["source_hash"]) == 64
    assert result["source_type"] == "lecture_transcript"
    assert result["classification"] == "synthetic"
    assert result["mime_type"] == "text/vtt"
    assert result["segments_extracted"] == 2
    assert result["characters_extracted"] > 0
    assert result["chunks_prepared"] >= 1
    assert "content" not in result and "chunks" not in result
    assert "HTTP requests have methods" not in response.text


def test_ingestion_prepare_requires_internal_service_authentication(client):
    response = client.post(
        "/_internal/v1/ai/ingestion/prepare",
        json={
            "file_name": "synthetic-lecture.vtt",
            "source_bytes_base64": base64.b64encode(b"WEBVTT").decode("ascii"),
            "provenance": make_provenance(),
        },
    )
    assert response.status_code == 401


def test_ingestion_prepare_rejects_public_or_unclassified_source_content(client, service_token):
    provenance = make_provenance()
    provenance["classification"] = "public"
    provenance["source_type"] = "public_document"
    provenance["source_reference"] = "https://example.invalid/source"
    response = client.post(
        "/_internal/v1/ai/ingestion/prepare",
        headers={"X-Internal-Service-Token": service_token},
        json={
            "file_name": "source.pdf",
            "source_bytes_base64": base64.b64encode(b"%PDF-fake").decode("ascii"),
            "provenance": provenance,
        },
    )
    assert response.status_code == 422


def test_ingestion_prepare_rejects_path_like_names_and_invalid_base64(client, service_token):
    headers = {"X-Internal-Service-Token": service_token}
    provenance = make_provenance()
    path_name = client.post(
        "/_internal/v1/ai/ingestion/prepare",
        headers=headers,
        json={
            "file_name": "../private.vtt",
            "source_bytes_base64": base64.b64encode(b"WEBVTT").decode("ascii"),
            "provenance": provenance,
        },
    )
    assert path_name.status_code == 422

    malformed_base64 = client.post(
        "/_internal/v1/ai/ingestion/prepare",
        headers=headers,
        json={
            "file_name": "synthetic.vtt",
            "source_bytes_base64": "not-base64!!!",
            "provenance": provenance,
        },
    )
    assert malformed_base64.status_code == 400


def test_ingestion_prepare_rejects_sources_over_one_mib(client, service_token):
    response = client.post(
        "/_internal/v1/ai/ingestion/prepare",
        headers={"X-Internal-Service-Token": service_token},
        json={
            "file_name": "synthetic-large.vtt",
            "source_bytes_base64": base64.b64encode(b"x" * (1_048_576 + 1)).decode("ascii"),
            "provenance": make_provenance(),
        },
    )
    assert response.status_code == 413
