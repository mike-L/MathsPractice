# Test files

A test file is a `.json` file holding one or more tests. Save it in iCloud Drive or on the iPad, then in the app tap
**Open test file**. The app keeps its own copy, so the test works offline from then on. To change a test, open a new
file that uses the same `id`. The built-in tests are in `docs/tests.json` and use this same format.

```json
{
  "format": "maths-practice-tests",
  "version": 1,
  "prompt": "Adding with numbers up to 20, getting harder",
  "tests": [
    {
      "id": "plus-to-20",
      "title": "Plus to 20",
      "orders": ["random"],
      "sections": [
        { "count": 8, "op": "+", "left": [10, 20], "right": [1, 9], "eitherWay": true },
        { "count": 7, "op": "+", "left": [11, 19], "right": [11, 19] }
      ]
    }
  ]
}
```

## Each test
| Field | Meaning |
|---|---|
| `id` | Small letters, numbers and dashes. Past attempts are grouped by it, so keep it the same when editing a test. |
| `title` | Up to 40 characters. |
| `sections` | Groups of questions, always asked in this sequence. At most 24 questions in total. |
| `orders` | Optional, for times tables only (`×` with one side fixed). `"inOrder"`, `"random"` or both. In order asks each question once, such as 1 to 12. Every other test is random, which shuffles within each section. |
| `targetSeconds` | Optional. An attempt with everything right within this time earns a star. It never stops the test. |
| `prompt` | Optional. The request the test was made from. It can also go at the top of the file, for all its tests. |

## Each section
Either a rule, which picks new questions every time:

| Field | Meaning |
|---|---|
| `count` | How many questions to ask. |
| `op` | `+`, `-`, `×` or `÷`. |
| `left`, `right` | `[smallest, largest]` for the number on each side, from 0 to 999. |
| `answers` | Optional `[smallest, largest]` for the answer. |
| `eitherWay` | Optional, `+` and `×` only. `true` also allows the two numbers to swap sides. |

Subtraction never goes below zero and division always comes out whole.

Or a written-out list, with text of up to 20 characters:

```json
{ "count": 2, "items": [{ "text": "half of 18 =", "answer": 9 }, { "text": "double 7 =", "answer": 14 }] }
```

If `count` is more than the number of possible questions, some repeat, except in order.

Answers must be whole numbers from 0 to 9999. Fractions, decimals and negative answers can't be read yet.
