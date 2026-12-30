import { expect, it } from "vitest";
import { projectFields } from "@/test/fixtures/projects";
import { codeFromAnswers, codeProblem } from "./projectCode";

const answers = { program: "WAHR", publish_date: "2026-03-01" };

it("makes a free code of at most 32 characters, without half words", () => {
  const code = (name: string, used: string[] = []) =>
    codeFromAnswers(projectFields, answers, name, used);
  expect(code("Men's Retreat")).toBe("WAHR-Mens-Retreat");
  expect(code("Spring", ["WAHR-Spring", "wahr-spring-2"])).toBe("WAHR-Spring-3");
  const long = "Opening Night Main Stage Session";
  expect(code(long)).toBe("WAHR-Opening-Night-Main-Stage");
  expect(codeProblem(code(long, [code(long)]))).toBeNull();
});

it("waits for the name and every required answer", () => {
  expect(codeFromAnswers(projectFields, answers, " ", [])).toBe("");
  expect(codeFromAnswers(projectFields, { program: "WAHR" }, "Spring", [])).toBe("");
  expect(codeFromAnswers([], {}, "Spring retreat", [])).toBe("Spring-retreat");
});
