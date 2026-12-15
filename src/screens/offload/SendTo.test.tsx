import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { launcherProfiles, manifestFiles } from "@/test/fixtures/preview";
import { PlanList } from "./PlanList";
import { planItems, type RowOverrides } from "./planItems";
import type { SendToProps } from "./SendTo";

afterEach(cleanup);

const items = planItems(manifestFiles);
const CLIP1 = "A003/A003_C001_1201XQ.RDC/A003_C001_1201XQ";
const FIRST_FILE = "A003/A003_C001_1201XQ.RDC/A003_C001_1201XQ_001.R3D";

function Harness({ spy, rules = true }: { spy: (p: string | null) => void; rules?: boolean }) {
  const [chosen, setChosen] = useState<RowOverrides>({});
  const sendTo: SendToProps = {
    profiles: launcherProfiles,
    chosen,
    targets: new Map([[FIRST_FILE, "05_GRADE/03/A003"]]),
    onChoose: (key, profile) => {
      spy(profile);
      setChosen(profile ? { [key]: profile } : {});
    },
  };
  return (
    <PlanList
      items={items}
      excluded={new Set()}
      onExcludedChange={() => {}}
      sendTo={rules ? sendTo : undefined}
    />
  );
}

const select = () => screen.getByRole<HTMLSelectElement>("combobox", { name: `Send ${CLIP1} to` });

describe("Send to… in the plan list", () => {
  it("lists the project's launcher profiles by label, after the rules", () => {
    render(<Harness spy={() => {}} />);
    const options = [...select().options].map((o) => o.textContent);
    expect(options).toEqual([
      "By the project's rules",
      "Originals (ocf)",
      "Graded stills (graded)",
      "Proxies (proxy)",
    ]);
    expect(select().value).toBe("");
  });

  it("choosing a profile shows the tag and the target folder, without toggling the row", () => {
    const spy = vi.fn();
    render(<Harness spy={spy} />);
    fireEvent.change(select(), { target: { value: "graded" } });
    expect(spy).toHaveBeenCalledWith("graded");
    expect(screen.getByText("overridden")).toBeTruthy();
    expect(screen.getByText("05_GRADE/03/A003")).toBeTruthy();
    expect(screen.getByText("6 to copy")).toBeTruthy(); // still selected
  });

  it("resets to the project's rules", () => {
    const spy = vi.fn();
    render(<Harness spy={spy} />);
    fireEvent.change(select(), { target: { value: "graded" } });
    fireEvent.click(screen.getByRole("button", { name: /Reset .* to the project's rules/ }));
    expect(spy).toHaveBeenLastCalledWith(null);
    expect(screen.queryByText("overridden")).toBeNull();
    expect(select().value).toBe("");
  });

  it("is absent without sendTo (the as-is layout)", () => {
    render(<Harness spy={() => {}} rules={false} />);
    expect(screen.queryByRole("combobox", { name: /^Send / })).toBeNull();
    expect(screen.queryByText("Send to")).toBeNull();
  });
});
