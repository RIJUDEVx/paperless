# Triage labels

The skills (`triage`, `code-review`, `full-send`) give every triaged issue one category and one state. This file maps those roles to GitHub labels. A personal repo has no issue types or Projects, so both roles are labels.

## Category labels

| Skill category | Label | Meaning |
| --- | --- | --- |
| `bug` | `bug` | Existing behaviour is incorrect or harmful |
| `enhancement` | `enhancement` | New capability or bounded internal work |

## State labels

| Skill state | Label | Meaning |
| --- | --- | --- |
| `needs-triage` | `needs-triage` | Maintainer evaluation required |
| `needs-info` | `needs-info` | Waiting for reporter information |
| `ready-for-agent` | `ready-for-agent` | Fully specified and suitable for an agent |
| `ready-for-human` | `ready-for-human` | Requires human judgement or implementation |
| `wontfix` | `wontfix` | Will not be actioned |

## Invariants

- Every triaged issue has exactly one category label and one state label.
- `needs-triage` and `needs-info` are intake states; triage replaces them when it finishes.
- `ready-for-agent` and `ready-for-human` describe who executes, not delivery status.
- An agent claims only open, unassigned issues labelled `ready-for-agent`.
- `wontfix` closes the issue with GitHub's `not planned` reason.
- Create a missing label with `gh label create <name>` before applying it.
