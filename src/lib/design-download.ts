"use client";

/**
 * The design page's "Download PDF": the page registers what the button does, and the header's
 * "Download PDF" button (app-shell) runs it. On other pages that button is a link to the design
 * page, which is where the download happens; on the design page itself a link to the same page
 * did nothing.
 */
import { create } from "zustand";

type Slot = { run: (() => void) | null; busy: boolean; set: (run: (() => void) | null, busy?: boolean) => void };
export const useDownloadSlot = create<Slot>()((set) => ({ run: null, busy: false, set: (run, busy = false) => set({ run, busy }) }));
