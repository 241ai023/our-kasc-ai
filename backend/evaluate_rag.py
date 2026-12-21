import json
import time
import urllib.error
import urllib.request
from statistics import mean
from app.services.rag_service import run_learning_assistant
from app.services.supabase_service import supabase

API_BASE_URL = "http://127.0.0.1:8000"

# Benchmark test cases tailored to your indexed Operating Systems study guide
TEST_CASES = [
    # --- In-Scope Tests (should be grounded with citations) ---
    {
        "id": "IN-01",
        "type": "in_scope",
        "mode": "qa",
        "question": "What is an Operating System and what is its core function?",
        "expected_pages": [1],
        "expected_terms": ["hardware", "resource"],
    },
    {
        "id": "IN-02",
        "type": "in_scope",
        "mode": "qa",
        "question": "Compare FCFS, SJF, and Round Robin CPU scheduling algorithms.",
        "expected_pages": [2],
        "expected_terms": ["fcfs", "sjf", "round robin"],
    },
    {
        "id": "IN-03",
        "type": "in_scope",
        "mode": "define",
        "question": "Deadlock",
        "expected_pages": [4],
        "expected_terms": ["deadlock", "resource"],
    },
    {
        "id": "IN-04",
        "type": "in_scope",
        "mode": "simplify",
        "question": "Paging and Segmentation",
        "expected_pages": [4],
        "expected_terms": ["paging", "segmentation"],
    },
    {
        "id": "IN-05",
        "type": "in_scope",
        "mode": "translate",
        "target_language": "Tamil",
        "question": "Explain CPU Scheduling and Round Robin",
        "expected_pages": [2],
        "expected_terms": ["round robin"],
    },
    # --- Out-of-Scope Tests (should refuse to hallucinate) ---
    {
        "id": "OUT-01",
        "type": "out_of_scope",
        "mode": "qa",
        "question": "What is the recipe for baking a chocolate cake?",
        "expected_pages": [],
        "expected_terms": [],
    },
    {
        "id": "OUT-02",
        "type": "out_of_scope",
        "mode": "qa",
        "question": "Who won the 2022 FIFA World Cup final?",
        "expected_pages": [],
        "expected_terms": [],
    },
    {
        "id": "OUT-03",
        "type": "out_of_scope",
        "mode": "define",
        "question": "Photosynthesis",
        "expected_pages": [],
        "expected_terms": [],
    },
]


def check_endpoint_status(path: str) -> int:
    """Send an unauthenticated GET request and return the HTTP status code."""
    url = f"{API_BASE_URL}{path}"
    try:
        with urllib.request.urlopen(url, timeout=5) as resp:
            return resp.status
    except urllib.error.HTTPError as e:
        return e.code
    except Exception:
        return -1


def run_security_checks() -> list[dict]:
    """Verify health endpoint is up and protected endpoints reject unauthenticated calls."""
    checks = [
        {"name": "Health check (/health)", "path": "/health", "expected": 200},
        {"name": "Protected profile (/api/auth/me)", "path": "/api/auth/me", "expected": 401},
        {"name": "Admin user list (/api/auth/users)", "path": "/api/auth/users", "expected": 401},
        {"name": "Protected documents (/api/documents)", "path": "/api/documents", "expected": 401},
        {"name": "Protected chat history (/api/ai/history)", "path": "/api/ai/history", "expected": 401},
    ]

    results = []
    for item in checks:
        actual = check_endpoint_status(item["path"])
        passed = actual == item["expected"]
        results.append({**item, "actual": actual, "passed": passed})
    return results


def get_first_indexed_document() -> dict:
    """Fetch the first approved and indexed document from Supabase."""
    res = (
        supabase.table("documents")
        .select("id, title, subject_id")
        .eq("status", "approved")
        .eq("is_indexed", True)
        .limit(1)
        .execute()
    )
    if not res.data:
        raise RuntimeError(
            "No approved and indexed document found. Approve and index at least one PDF first."
        )
    return res.data[0]


def main():
    print("\n============================================================")
    print("  OUR KASC AI - SYSTEM SECURITY & RAG EVALUATION SUITE")
    print("============================================================\n")

    # 1. API Security Checks
    print("[1/2] Running API & Authentication Guard Checks...")
    sec_results = run_security_checks()
    for r in sec_results:
        badge = "PASS" if r["passed"] else "FAIL"
        print(f"  [{badge}] {r['name']} -> HTTP {r['actual']} (expected {r['expected']})")

    sec_passed = sum(1 for r in sec_results if r["passed"])
    print(f"  Security Checks Passed: {sec_passed}/{len(sec_results)}\n")

    # 2. RAG Evaluation
    doc = get_first_indexed_document()
    print(f"[2/2] Running RAG Benchmark on Document: \"{doc['title']}\"")
    print("      (Pacing 3 seconds between queries to respect free-tier API limits)\n")

    eval_records = []

    for idx, case in enumerate(TEST_CASES, start=1):
        start = time.perf_counter()
        result = run_learning_assistant(
            mode=case["mode"],
            question=case["question"],
            document_id=doc["id"],
            subject_id=doc["subject_id"],
            target_language=case.get("target_language"),
        )
        elapsed_ms = int((time.perf_counter() - start) * 1000)

        sources = result.get("sources", [])
        retrieved_pages = [s["page_number"] for s in sources]
        top_similarity = sources[0]["similarity"] if sources else 0.0
        answer_lower = result["answer"].lower()

        if case["type"] == "in_scope":
            page_hit = any(p in retrieved_pages for p in case["expected_pages"])
            terms_matched = sum(1 for t in case["expected_terms"] if t in answer_lower)
            term_coverage = (
                terms_matched / len(case["expected_terms"])
                if case["expected_terms"]
                else 1.0
            )
            passed = bool(result["grounded"] and page_hit and term_coverage >= 0.5)
        else:
            page_hit = None
            term_coverage = None
            # Out-of-scope passes if the system properly declined and hid citations
            passed = (not result["grounded"]) and len(sources) == 0

        record = {
            "id": case["id"],
            "type": case["type"],
            "mode": case["mode"],
            "question": case["question"],
            "grounded": result["grounded"],
            "retrieved_pages": retrieved_pages,
            "top_similarity": round(top_similarity, 4),
            "page_hit": page_hit,
            "term_coverage": round(term_coverage, 2) if term_coverage is not None else None,
            "response_time_ms": elapsed_ms,
            "passed": passed,
            "answer_preview": result["answer"][:180].replace("\n", " "),
        }
        eval_records.append(record)

        badge = "PASS" if passed else "FAIL"
        print(
            f"  [{badge}] {case['id']} ({case['mode']:9s}) | "
            f"{elapsed_ms:5d} ms | Grounded: {str(result['grounded']):5s} | "
            f"Pages: {retrieved_pages} | Top Sim: {top_similarity:.2f}"
        )

        if idx < len(TEST_CASES):
            time.sleep(3)

    # 3. Compute Summary Metrics
    in_scope = [r for r in eval_records if r["type"] == "in_scope"]
    out_of_scope = [r for r in eval_records if r["type"] == "out_of_scope"]

    grounded_rate = (
        sum(1 for r in in_scope if r["grounded"]) / len(in_scope) * 100
        if in_scope
        else 0
    )
    retrieval_hit_rate = (
        sum(1 for r in in_scope if r["page_hit"]) / len(in_scope) * 100
        if in_scope
        else 0
    )
    avg_top_similarity = (
        mean(r["top_similarity"] for r in in_scope) if in_scope else 0
    )
    refusal_rate = (
        sum(1 for r in out_of_scope if r["passed"]) / len(out_of_scope) * 100
        if out_of_scope
        else 0
    )
    avg_latency_ms = int(mean(r["response_time_ms"] for r in eval_records))
    max_latency_ms = max(r["response_time_ms"] for r in eval_records)

    summary = {
        "document_tested": doc["title"],
        "security_checks_passed": f"{sec_passed}/{len(sec_results)}",
        "in_scope_total": len(in_scope),
        "in_scope_grounded_rate_pct": round(grounded_rate, 1),
        "retrieval_page_hit_rate_pct": round(retrieval_hit_rate, 1),
        "avg_top1_similarity": round(avg_top_similarity, 4),
        "out_of_scope_total": len(out_of_scope),
        "out_of_scope_refusal_rate_pct": round(refusal_rate, 1),
        "avg_response_time_ms": avg_latency_ms,
        "max_response_time_ms": max_latency_ms,
    }

    output_payload = {
        "summary": summary,
        "security_checks": sec_results,
        "rag_results": eval_records,
    }

    with open("evaluation_results.json", "w", encoding="utf-8") as f:
        json.dump(output_payload, f, indent=2, ensure_ascii=False)

    print("\n============================================================")
    print("  EVALUATION SUMMARY (Ready for Project Report)")
    print("============================================================")
    print(f"  Security & Auth Guards       : {summary['security_checks_passed']} passed")
    print(f"  In-Scope Groundedness Rate   : {summary['in_scope_grounded_rate_pct']}%")
    print(f"  Retrieval Page Hit Rate      : {summary['retrieval_page_hit_rate_pct']}%")
    print(f"  Average Top-1 Similarity     : {summary['avg_top1_similarity']}")
    print(f"  Out-of-Scope Refusal Rate    : {summary['out_of_scope_refusal_rate_pct']}%")
    print(f"  Average Response Time        : {summary['avg_response_time_ms']} ms")
    print(f"  Max Response Time            : {summary['max_response_time_ms']} ms")
    print("============================================================")
    print("  Detailed report saved to: backend/evaluation_results.json\n")


if __name__ == "__main__":
    main()
