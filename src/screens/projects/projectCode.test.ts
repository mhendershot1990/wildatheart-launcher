import { expect, it } from "vitest";
import { projectFields } from "@/test/fixtures/projects";
import { codeFromAnswers, codeProblem } from "./projectCode";

const answers = (short_title: string) => ({
  program: "WAHR",
  publish_date: "2026-03-01",
  short_title,
});

it("makes a free code of at most 32 characters, without half words", () => {
  const code = (title: string, used: string[] = []) =>
    codeFromAnswers(projectFields, answers(title), "", used);
  expect(code("Spring")).toBe("WAHR-Spring");
  expect(code("Spring", ["WAHR-Spring", "wahr-spring-2"])).toBe("WAHR-Spring-3");
  const long = "Opening-Night-Main-Stage-Session";
  expect(code(long)).toBe("WAHR-Opening-Night-Main-Stage");
  expect(codeProblem(code(long, [code(long)]))).toBeNull();
});

it("waits for every required answer, and uses the name when there are no fields", () => {
  expect(codeFromAnswers(projectFields, { program: "WAHR" }, "Spring", [])).toBe("");
  expect(codeFromAnswers([], {}, "Spring retreat", [])).toBe("Spring-retreat");
});
