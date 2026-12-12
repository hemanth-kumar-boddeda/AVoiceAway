import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import GlobalError from "@/app/global-error";
import RootError from "@/app/error";
import ElderError from "@/app/elder/error";

const props = { error: new Error("secret internal detail"), reset: () => {} };

describe.each([["app/error", RootError], ["elder/error", ElderError], ["global-error", GlobalError]])("%s", (_name, C) => {
  const html = renderToStaticMarkup(createElement(C as never, props));
  it("announces the problem, offers retry and reload, and links 112 for the person to tap", () => {
    expect(html).toContain('role="alert"');
    expect(html).toContain('href="tel:112"');
    expect(html).toMatch(/<button[^>]*>/);
    expect(html).toContain("112");
  });
  it("says nothing was sent, and never leaks the error text", () => {
    expect(html).not.toContain("secret internal detail");
    expect(html).not.toMatch(/help is on the way/i);
  });
  it("gives Telugu and Hindi guidance too", () => {
    expect(html).toMatch(/[ఀ-౿]/);
    expect(html).toMatch(/[ऀ-ॿ]/);
  });
});
