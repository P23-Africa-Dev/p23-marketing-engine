import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { buildTrackedLink, slugify, TrackedLinkBuilder, where } from "./tracked-link-builder";

describe("buildTrackedLink", () => {
  it("tags a link for each platform, per post", () => {
    for (const source of ["linkedin", "x", "youtube", "facebook"]) {
      expect(buildTrackedLink({ page: "https://p23africa.com/playbooks", utmSource: source, campaign: "Kenya Playbook", postRef: "Launch post" })).toEqual({
        url: `https://p23africa.com/playbooks?utm_source=${source}&utm_medium=social&utm_campaign=kenya-playbook&utm_content=launch-post`,
      });
    }
  });

  it("builds a bio link without a post reference, and keeps the page's own query", () => {
    expect(buildTrackedLink({ page: "https://p23africa.com/?ref=a", utmSource: "ig", campaign: "bio" })).toEqual({
      url: "https://p23africa.com/?ref=a&utm_source=ig&utm_medium=social&utm_campaign=bio",
    });
  });

  it("refuses a page that isn't a web address, and a missing campaign", () => {
    expect(buildTrackedLink({ page: "p23africa.com", utmSource: "x", campaign: "a" })).toEqual({ error: "Enter the full page address, starting with https://" });
    expect(buildTrackedLink({ page: "https://p23africa.com", utmSource: "x", campaign: "  ¿? " })).toEqual({ error: "Name the campaign first" });
    expect(slugify("Côte d’Ivoire Entry!")).toBe("cote-d-ivoire-entry");
  });
});

describe("where", () => {
  it("names where the link goes on each platform", () => {
    expect(where("LinkedIn")).toBe("a LinkedIn post");
    expect(where("X (Twitter)")).toBe("an X (Twitter) post");
    expect(where("Facebook")).toBe("a Facebook post");
    expect(where("YouTube")).toBe("a YouTube video's description");
  });
});

describe("TrackedLinkBuilder", () => {
  it("copies the link once it's valid, and says what's missing otherwise", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });
    render(<TrackedLinkBuilder platformName="LinkedIn" utmSource="linkedin" perPost siteUrl="https://p23africa.com/" />);

    expect(screen.getByTestId("link-output").textContent).toBe("Name the campaign first: your tracked link appears here.");
    fireEvent.click(screen.getByTestId("link-copy"));
    expect(screen.getByTestId("link-error").textContent).toBe("Name the campaign first");
    expect(writeText).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("link-campaign"), { target: { value: "Kenya" } });
    fireEvent.click(screen.getByTestId("link-copy"));
    await screen.findByText("Copied");
    expect(writeText).toHaveBeenCalledWith("https://p23africa.com/?utm_source=linkedin&utm_medium=social&utm_campaign=kenya");
  });

  it("offers a bio link on Instagram and TikTok", () => {
    render(<TrackedLinkBuilder platformName="Instagram" utmSource="ig" perPost={false} siteUrl="https://p23africa.com/" />);
    expect(screen.getByText("Build your bio link")).toBeTruthy();
    expect(screen.queryByTestId("link-post")).toBeNull();
    expect(screen.getByTestId("link-output").textContent).toBe("https://p23africa.com/?utm_source=ig&utm_medium=social&utm_campaign=bio");
  });
});
