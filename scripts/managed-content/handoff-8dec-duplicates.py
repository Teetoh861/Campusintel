"""The owner's GST111 duplicate rule. Input and output are JSON; no filesystem writes."""
import collections
import difflib
import json
import re
import sys


def normalize(text):
    return re.sub(r"[^a-z0-9]+", " ", text.lower()).strip()


def key(question):
    return (normalize(question["payload"]["prompt"]),
            tuple(sorted(set(map(normalize, question["payload"]["options"])))))


def answer(question):
    payload = question["payload"]
    return normalize(payload["options"][payload["correctOption"]])


def classify(live, owner):
    exact, buckets, groups = {}, collections.defaultdict(list), collections.defaultdict(list)
    for question in live:
        identity = key(question)
        exact.setdefault(identity, question)
        buckets[identity[1]].append(question)
    for question in owner:
        groups[key(question)].append(question)
    conflicts = {identity: group for identity, group in groups.items()
                 if identity not in exact and len({answer(q) for q in group}) > 1}
    seen, added, skipped = {}, [], []
    for question in owner:
        identity = key(question)
        match = exact.get(identity)
        reason = "already live" if match else None
        if question["id"] == "GST111-03-011":
            assert question["payload"]["options"][3] == ""
            reason, match = "option D is empty in her file", None
        if not reason and identity in conflicts:
            reason = "conflicting answers"
            match = next(q for q in conflicts[identity] if answer(q) != answer(question))
        if not reason:
            match = next((q for q in buckets[identity[1]] if answer(q) == answer(question)
                          and difflib.SequenceMatcher(None, identity[0], key(q)[0]).ratio() >= 0.9), None)
            if match:
                reason = "near-copy"
            elif identity in seen:
                reason, match = "repeat", seen[identity]
        if reason:
            skipped.append({"course": "GST111", "her id": question["id"],
                            "her question": question["payload"]["prompt"], "reason": reason,
                            "matching id": match["id"] if match else "",
                            "matching question": match["payload"]["prompt"] if match else ""})
        else:
            added.append(question["id"])
        seen.setdefault(identity, question)
    # The first owner appearance determines a live question's new topic, even when later copies disagree.
    first = {}
    for question in owner:
        first.setdefault(key(question), question["payload"]["section"])
    topics = {question["id"]: first[key(question)] for question in live if key(question) in first}
    return {"added": added, "skipped": skipped, "topics": topics, "distinct": len(groups)}


if __name__ == "__main__":
    request = json.load(sys.stdin)
    json.dump(classify(request["live"], request["owner"]), sys.stdout, ensure_ascii=False)
