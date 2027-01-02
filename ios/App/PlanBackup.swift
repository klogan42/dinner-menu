import Foundation
import Security

/// Copies of name-only plans in iCloud Keychain, so they turn up on the person's next iPhone. With iCloud
/// Keychain off, a copy just stays on this one.
///
/// Removing a copy removes it from all their devices, so that only happens when they delete the plan.
enum PlanBackup {
    private static var query: [CFString: Any] {
        [
            kSecClass: kSecClassGenericPassword,
            // Per site, so a debug build never offers or removes a plan from the live one
            kSecAttrService: "dinnertable.plan.\(AppConfig.baseURL.absoluteString)",
            kSecAttrSynchronizable: true,
            kSecUseDataProtectionKeychain: true,
        ]
    }

    /// There can be several, if someone started a new plan before an old one had arrived from iCloud.
    static var all: [GuestPlan] {
        var request = query
        request[kSecMatchLimit] = kSecMatchLimitAll
        request[kSecReturnAttributes] = true
        request[kSecReturnData] = true
        var result: CFTypeRef?
        guard SecItemCopyMatching(request as CFDictionary, &result) == errSecSuccess, let items = result as? [[CFString: Any]] else { return [] }
        return items
            .compactMap { ($0[kSecValueData] as? Data).flatMap { try? JSONDecoder().decode(GuestPlan.self, from: $0) } }
            .sorted { ($0.name, $0.id) < ($1.name, $1.id) }
    }

    @discardableResult
    static func save(_ plan: GuestPlan) -> Bool {
        guard let data = try? JSONEncoder().encode(plan) else { return false }
        var item = query
        item[kSecAttrAccount] = plan.id
        item[kSecValueData] = data
        item[kSecAttrAccessible] = kSecAttrAccessibleAfterFirstUnlock
        let status = SecItemAdd(item as CFDictionary, nil)
        guard status == errSecDuplicateItem else { return status == errSecSuccess }
        // There's a copy already, and it opens the plan even if its name can't be brought up to date
        var saved = query
        saved[kSecAttrAccount] = plan.id
        SecItemUpdate(saved as CFDictionary, [kSecValueData: data] as CFDictionary)
        return true
    }

    static func remove(_ plan: GuestPlan) {
        var item = query
        item[kSecAttrAccount] = plan.id
        SecItemDelete(item as CFDictionary)
    }
}
