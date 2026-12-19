"use client";

import { defineComponent } from "@openuidev/react-lang";
import { z } from "zod";

import { HonestText, useHonestySources } from "@/components/honest-text";

/** Facts from the user's story translated into the CV language (task fact-translate). The app
 *  adds them to the CV; numbers and names are checked against the story like any AI sentence. */
export const FactLines = defineComponent({
  name: "FactLines",
  description: "The user's facts translated into the CV language, one CV line per input line, same order. Only for the fact-translate task.",
  props: z.object({ lines: z.array(z.string()) }),
  component: ({ props }) => <FactLinesView lines={(props.lines ?? []).filter((x): x is string => typeof x === "string")} />,
});

function FactLinesView({ lines }: { lines: string[] }) {
  const sources = useHonestySources();
  return (
    <ul className="stack gap-4 small" style={{ listStyle: "disc", paddingLeft: 18 }} data-component="FactLines">
      {lines.map((l, i) => (
        <li key={i}>
          <HonestText text={l} sources={sources} />
        </li>
      ))}
    </ul>
  );
}

/** The lines of a FactLines program (its strings are JSON strings), or null. */
export function factLinesOf(program: string): string[] | null {
  const m = /FactLines\(\s*(\[[\s\S]*?\])\s*\)/.exec(program);
  if (!m) return null;
  try {
    const v = JSON.parse(m[1]);
    return Array.isArray(v) && v.every((x) => typeof x === "string") ? v : null;
  } catch {
    return null;
  }
}
