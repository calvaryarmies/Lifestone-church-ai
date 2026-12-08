import { describe, expect, it } from "vitest"
import { CREDITS_REGISTRY, RHEMA_MIT_NOTICE } from "./credits-registry"
import { WEB_CREDITS_REGISTRY, WEB_RHEMA_MIT_NOTICE } from "../../web/app/_lib/credits-registry-data"

describe("CREDITS_REGISTRY", () => {
  it("contains all required sources and matches the web credits registry verbatim", () => {
    const ids = CREDITS_REGISTRY.map((e) => e.id)
    expect(ids).toContain("rhema")
    expect(ids).toContain("bibliatodo")
    expect(ids).toContain("ebible")
    expect(ids).toContain("fcbh-bible-brain")
    expect(ids).toContain("cc-by-sa-packs")
    expect(ids).toContain("ofl-scripture-fonts")

    expect(RHEMA_MIT_NOTICE).toContain("Copyright (c) 2025 OpenBezal")
    expect(RHEMA_MIT_NOTICE).toContain("Permission is hereby granted, free of charge")

    expect(WEB_RHEMA_MIT_NOTICE).toBe(RHEMA_MIT_NOTICE)
    expect(WEB_CREDITS_REGISTRY).toEqual(CREDITS_REGISTRY)
  })

  it("uses 'used with permission' / 'used under licence' wording and never says 'partner'", () => {
    const combined = JSON.stringify(CREDITS_REGISTRY).toLowerCase()
    expect(combined).not.toContain("partner")
    expect(combined).toContain("used under licence")
    expect(combined).toContain("used with written permission")
  })
})
