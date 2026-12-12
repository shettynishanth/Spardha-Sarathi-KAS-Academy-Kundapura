import { describe, expect, it } from "vitest";
import {
  REQUIRED_CHECK_CONSTRAINT_SPECS,
  canonicalizeCheckExpression,
} from "../verification";

function getExpectedExpression(name: string): string {
  const spec = REQUIRED_CHECK_CONSTRAINT_SPECS.find((item) => item.name === name);
  if (!spec) {
    throw new Error(`Missing CHECK spec for ${name}`);
  }
  return spec.expectedExpression;
}

describe("PostgreSQL CHECK Constraint Canonicalization", () => {
  it("matches PostgreSQL 16 pg_get_constraintdef formats for all four affected constraints", () => {
    const cases: Array<{ name: string; pg16Defs: string[] }> = [
      {
        name: "exam_subjects_passing_marks_chk",
        pg16Defs: [
          "CHECK (((passing_marks >= (0)::numeric) AND (passing_marks <= max_marks)))",
          "CHECK (passing_marks >= (0)::numeric AND passing_marks <= max_marks)",
          "CHECK (passing_marks >= 0::numeric AND passing_marks <= max_marks)",
        ],
      },
      {
        name: "exam_marks_status_value_chk",
        pg16Defs: [
          'CHECK ((((status = ANY (ARRAY[\'ABSENT\'::"ExamMarkStatus", \'EXEMPT\'::"ExamMarkStatus"])) AND (marks_obtained IS NULL)) OR ((status = \'EVALUATED\'::"ExamMarkStatus") AND (((is_draft = true) AND ((marks_obtained IS NULL) OR (marks_obtained >= (0)::numeric))) OR ((is_draft = false) AND (marks_obtained IS NOT NULL) AND (marks_obtained >= (0)::numeric))))))',
          'CHECK (status = ANY (ARRAY[\'ABSENT\'::"ExamMarkStatus", \'EXEMPT\'::"ExamMarkStatus"]) AND marks_obtained IS NULL OR status = \'EVALUATED\'::"ExamMarkStatus" AND (is_draft = true AND (marks_obtained IS NULL OR marks_obtained >= (0)::numeric) OR is_draft = false AND marks_obtained IS NOT NULL AND marks_obtained >= (0)::numeric))',
        ],
      },
      {
        name: "exam_results_totals_non_neg_chk",
        pg16Defs: [
          "CHECK (((total_obtained >= (0)::numeric) AND (total_max_marks >= (0)::numeric)))",
          "CHECK (total_obtained >= (0)::numeric AND total_max_marks >= (0)::numeric)",
          "CHECK (total_obtained >= 0::numeric AND total_max_marks >= 0::numeric)",
        ],
      },
      {
        name: "exam_results_percentage_chk",
        pg16Defs: [
          "CHECK (((percentage IS NULL) OR ((percentage >= (0)::numeric) AND (percentage <= (100)::numeric))))",
          "CHECK (percentage IS NULL OR (percentage >= (0)::numeric AND percentage <= (100)::numeric))",
          "CHECK (percentage IS NULL OR (percentage >= 0::numeric AND percentage <= 100::numeric))",
        ],
      },
    ];

    for (const testCase of cases) {
      const expected = canonicalizeCheckExpression(
        getExpectedExpression(testCase.name)
      );
      expect(expected).not.toBeNull();

      for (const pg16Def of testCase.pg16Defs) {
        expect(canonicalizeCheckExpression(pg16Def)).toBe(expected);
      }
    }
  });

  it("preserves AND/OR operators directly following ::numeric casts without parentheses", () => {
    expect(
      canonicalizeCheckExpression(
        "CHECK (passing_marks >= (0)::numeric AND passing_marks <= max_marks)"
      )
    ).toBe("passing_marks >= 0 AND passing_marks <= max_marks");

    expect(
      canonicalizeCheckExpression(
        "CHECK (total_obtained >= 0::numeric AND total_max_marks >= 0::numeric)"
      )
    ).toBe("total_obtained >= 0 AND total_max_marks >= 0");

    expect(
      canonicalizeCheckExpression(
        "CHECK (percentage IS NULL OR (percentage >= 0::numeric AND percentage <= 100::numeric))"
      )
    ).toBe("percentage is null OR (percentage >= 0 AND percentage <= 100)");

    expect(
      canonicalizeCheckExpression(
        "CHECK ((((marks_obtained >= (0)::numeric AND marks_obtained <= (100)::numeric) OR is_draft = true)))"
      )
    ).toBe("(marks_obtained >= 0 AND marks_obtained <= 100) OR is_draft = true");
  });

  it("canonicalizes all 10 required CHECK constraints cleanly", () => {
    for (const spec of REQUIRED_CHECK_CONSTRAINT_SPECS) {
      const canonical = canonicalizeCheckExpression(spec.expectedExpression);
      expect(canonical).not.toBeNull();
      expect(canonical).toBe(
        canonicalizeCheckExpression(`CHECK (${spec.expectedExpression})`)
      );
    }
  });

  it("normalizes IN, ANY(ARRAY[...]), and ANY('{...}') enum representations equivalently", () => {
    const sqlIn = `"status" IN ('ABSENT', 'EXEMPT') AND "marks_obtained" IS NULL`;
    const pgAnyArray = `CHECK ((status = ANY (ARRAY['ABSENT'::"ExamMarkStatus", 'EXEMPT'::"ExamMarkStatus"])) AND (marks_obtained IS NULL))`;
    const pgAnyBrace = `CHECK ((status = ANY ('{ABSENT,EXEMPT}'::"ExamMarkStatus"[])) AND (marks_obtained IS NULL))`;

    const c1 = canonicalizeCheckExpression(sqlIn);
    const c2 = canonicalizeCheckExpression(pgAnyArray);
    const c3 = canonicalizeCheckExpression(pgAnyBrace);

    expect(c1).toBe("status in ('ABSENT', 'EXEMPT') AND marks_obtained is null");
    expect(c2).toBe(c1);
    expect(c3).toBe(c1);
  });

  it("preserves explicit casts only outside quoted literals and handles nested numeric parens", () => {
    const withLiteral = `CHECK (remarks = 'literal::numeric' AND marks_obtained >= ((0)::numeric))`;
    expect(canonicalizeCheckExpression(withLiteral)).toBe(
      "remarks = 'literal::numeric' AND marks_obtained >= 0"
    );
  });

  it("preserves SQL boolean precedence (NOT > AND > OR) and parenthesized grouping", () => {
    const groupedOrInsideAnd = canonicalizeCheckExpression("a = 1 AND (b = 2 OR c = 3)");
    const ungrouped = canonicalizeCheckExpression("a = 1 AND b = 2 OR c = 3");
    const withNot = canonicalizeCheckExpression("NOT (a = 1 AND b = 2)");
    const withoutNot = canonicalizeCheckExpression("a = 1 AND b = 2");

    expect(groupedOrInsideAnd).toBe("a = 1 AND (b = 2 OR c = 3)");
    expect(ungrouped).toBe("(a = 1 AND b = 2) OR c = 3");
    expect(groupedOrInsideAnd).not.toBe(ungrouped);
    expect(withNot).toBe("NOT (a = 1 AND b = 2)");
    expect(withNot).not.toBe(withoutNot);
  });

  it("rejects missing, altered, or weakened comparison and logical operators", () => {
    const expectedPassing = canonicalizeCheckExpression(
      getExpectedExpression("exam_subjects_passing_marks_chk")
    );
    expect(
      canonicalizeCheckExpression(
        "CHECK (((passing_marks >= (0)::numeric) OR (passing_marks <= max_marks)))"
      )
    ).not.toBe(expectedPassing);
    expect(
      canonicalizeCheckExpression(
        "CHECK (((passing_marks > (0)::numeric) AND (passing_marks <= max_marks)))"
      )
    ).not.toBe(expectedPassing);
    expect(
      canonicalizeCheckExpression(
        "CHECK (((passing_marks >= (0)::numeric) AND (passing_marks <= max_marks)) OR TRUE)"
      )
    ).not.toBe(expectedPassing);

    const expectedPercentage = canonicalizeCheckExpression(
      getExpectedExpression("exam_results_percentage_chk")
    );
    expect(
      canonicalizeCheckExpression(
        "CHECK (((percentage IS NULL) OR ((percentage >= (0)::numeric) OR (percentage <= (100)::numeric))))"
      )
    ).not.toBe(expectedPercentage);
    expect(
      canonicalizeCheckExpression(
        "CHECK (((percentage IS NULL) OR (percentage >= (0)::numeric)))"
      )
    ).not.toBe(expectedPercentage);

    const expectedMarksStatus = canonicalizeCheckExpression(
      getExpectedExpression("exam_marks_status_value_chk")
    );
    // Missing inner grouping parens around (is_draft = true ... OR is_draft = false ...) weakens status = 'EVALUATED' guard
    const weakenedMarksStatus =
      'CHECK ((((status = ANY (ARRAY[\'ABSENT\'::"ExamMarkStatus", \'EXEMPT\'::"ExamMarkStatus"])) AND (marks_obtained IS NULL)) OR ((status = \'EVALUATED\'::"ExamMarkStatus") AND (is_draft = true) AND ((marks_obtained IS NULL) OR (marks_obtained >= (0)::numeric))) OR ((is_draft = false) AND (marks_obtained IS NOT NULL) AND (marks_obtained >= (0)::numeric))))';
    expect(canonicalizeCheckExpression(weakenedMarksStatus)).not.toBe(
      expectedMarksStatus
    );

    // Unbalanced parentheses must fail to parse
    expect(canonicalizeCheckExpression("CHECK ((max_marks > 0)")).toBeNull();
  });
});
