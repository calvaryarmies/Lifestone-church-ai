import { create } from "zustand"

interface CreditsDialogState {
  isOpen: boolean
  openCredits: () => void
  closeCredits: () => void
  setOpen: (open: boolean) => void
}

export const useCreditsDialogStore = create<CreditsDialogState>((set) => ({
  isOpen: false,
  openCredits: () => set({ isOpen: true }),
  closeCredits: () => set({ isOpen: false }),
  setOpen: (isOpen) => set({ isOpen }),
}))
