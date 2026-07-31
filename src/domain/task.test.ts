import { describe, expect, it } from "vitest";
import { validateTaskTitle } from "./task";

describe("task domain", () => {
  it("normalizes lightweight Todo titles", () => {
    expect(validateTaskTitle("  回复   合作邮件 ")).toBe("回复 合作邮件");
  });

  it("rejects empty Todo titles", () => {
    expect(() => validateTaskTitle(" \n ")).toThrow("请输入 Todo 内容");
  });
});
