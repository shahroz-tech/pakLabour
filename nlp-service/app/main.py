import time
from typing import Literal
from fastapi import FastAPI
from pydantic import BaseModel, Field

MODEL_VERSION = "paklabour-lexicon-v1.0.0"

POSITIVE_WORDS = {
    "good", "great", "excellent", "professional", "clean", "fast", "honest",
    "punctual", "skilled", "reliable", "neat", "best", "polite", "hardworking",
    "recommended", "timely", "satisfied", "quality", "perfect", "helpful",
}
NEGATIVE_WORDS = {
    "bad", "poor", "late", "rude", "incomplete", "worst", "slow", "careless",
    "unprofessional", "damaged", "overcharged", "scam", "fraud", "lazy", "broken",
    "terrible", "dishonest", "dirty", "delay", "failed",
}

app = FastAPI(title="Pak-Labour NLP Service", version=MODEL_VERSION)


class SentimentRequest(BaseModel):
    review_id: str
    text: str = Field(min_length=1, max_length=5000)
    rating: float | None = Field(default=None, ge=1.0, le=5.0)


class SentimentResponse(BaseModel):
    review_id: str
    label: Literal["POSITIVE", "NEGATIVE", "NEUTRAL"]
    confidence: float
    model_version: str
    processing_time_ms: int


@app.get("/health")
def health() -> dict[str, str]:
    return {
        "status": "ok",
        "service": "nlp-service",
        "model_version": MODEL_VERSION,
    }


@app.post("/analyze-sentiment", response_model=SentimentResponse)
def analyze_sentiment(payload: SentimentRequest) -> SentimentResponse:
    """
    Deterministic lexicon + rating-assisted sentiment classifier for decision support.
    Never triggers automatic suspension or review removal.
    """
    started = time.perf_counter()
    tokens = {tok.strip(".,!?;:\"'()").lower() for tok in payload.text.split()}
    pos_hits = len(tokens & POSITIVE_WORDS)
    neg_hits = len(tokens & NEGATIVE_WORDS)
    score = pos_hits - neg_hits

    if payload.rating is not None:
        if payload.rating >= 4.0:
            score += 1
        elif payload.rating <= 2.0:
            score -= 1

    if score > 0:
        label: Literal["POSITIVE", "NEGATIVE", "NEUTRAL"] = "POSITIVE"
    elif score < 0:
        label = "NEGATIVE"
    else:
        label = "NEUTRAL"

    magnitude = abs(score)
    confidence = round(min(0.98, 0.55 + magnitude * 0.12), 4)
    elapsed_ms = max(1, int((time.perf_counter() - started) * 1000))

    return SentimentResponse(
        review_id=payload.review_id,
        label=label,
        confidence=confidence,
        model_version=MODEL_VERSION,
        processing_time_ms=elapsed_ms,
    )
