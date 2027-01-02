import Foundation
import Security

enum AppConfig {
    static let appGroup = "group.space.dinnertable.app"
    static let callbackScheme = "dinnertable"

    /// Set per build configuration in Config/*.xcconfig.
    static let baseURL: URL = {
        let value = Bundle.main.object(forInfoDictionaryKey: "DTBaseURL") as? String ?? ""
        return URL(string: value).flatMap { $0.host() == nil ? nil : $0 } ?? URL(string: "https://dinnertable.space")!
    }()
}

/// A plan started with only a name. There's no email or password, so the token is the only way in.
struct GuestPlan: Codable, Equatable, Identifiable {
    var id: String
    var name: String
    var token: String
}

/// The sign-in token, in the keychain where the widget and share extension can read it too.
enum TokenStore {
    private static var query: [CFString: Any] {
        [
            kSecClass: kSecClassGenericPassword,
            kSecAttrService: "dinnertable.token",
            // An app group doubles as a keychain group
            kSecAttrAccessGroup: AppConfig.appGroup,
            kSecUseDataProtectionKeychain: true,
        ]
    }

    static var token: String? {
        var request = query
        request[kSecReturnData] = true
        var result: CFTypeRef?
        guard SecItemCopyMatching(request as CFDictionary, &result) == errSecSuccess, let data = result as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }

    /// The plan the token opens, if it was started with only a name rather than a website account.
    static var guest: GuestPlan? {
        var request = query
        request[kSecReturnAttributes] = true
        var result: CFTypeRef?
        guard let token, SecItemCopyMatching(request as CFDictionary, &result) == errSecSuccess,
              let item = result as? [CFString: Any],
              let id = item[kSecAttrAccount] as? String, !id.isEmpty,
              let name = item[kSecAttrLabel] as? String else { return nil }
        return GuestPlan(id: id, name: name, token: token)
    }

    @discardableResult
    static func save(_ token: String, guest: GuestPlan? = nil) -> Bool {
        clear()
        var item = query
        item[kSecValueData] = Data(token.utf8)
        if let guest {
            item[kSecAttrAccount] = guest.id
            item[kSecAttrLabel] = guest.name
        }
        // Readable while locked so the Lock Screen widget works, but never copied to another device
        item[kSecAttrAccessible] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        return SecItemAdd(item as CFDictionary, nil) == errSecSuccess
    }

    /// Changes the name kept with a name-only plan, without letting go of its token.
    static func rename(_ guest: GuestPlan) {
        SecItemUpdate(query as CFDictionary, [kSecAttrLabel: guest.name] as CFDictionary)
    }

    static func clear() {
        SecItemDelete(query as CFDictionary)
    }
}

/// What was last loaded, for when there's no connection, and the shopping changes not yet sent. The widget
/// uses the plan too.
enum LocalStore {
    private static func url(_ name: String) -> URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: AppConfig.appGroup)?.appending(path: name)
    }

    private static func read<T: Decodable>(_ type: T.Type, _ name: String) -> T? {
        guard let url = url(name), let data = try? Data(contentsOf: url) else { return nil }
        return try? JSONDecoder().decode(type, from: data)
    }

    private static func write<T: Encodable>(_ value: T, _ name: String) {
        guard let url = url(name), let data = try? JSONEncoder().encode(value) else { return }
        try? data.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }

    static var plan: Plan? {
        get { read(Plan.self, "plan.json") }
        set { newValue.map { write($0, "plan.json") } }
    }

    static var outbox: [ShoppingAction] {
        get { read([ShoppingAction].self, "outbox.json") ?? [] }
        set { write(newValue, "outbox.json") }
    }

    static var recipes: [Recipe] {
        get { read([Recipe].self, "recipes.json") ?? [] }
        set { write(newValue, "recipes.json") }
    }

    /// Nil until they've loaded once.
    static var restaurants: [Restaurant]? {
        get { read([Restaurant].self, "restaurants.json") }
        set { newValue.map { write($0, "restaurants.json") } }
    }

    static func clear() {
        for name in ["plan.json", "outbox.json", "recipes.json", "restaurants.json"] {
            if let url = url(name) { try? FileManager.default.removeItem(at: url) }
        }
    }
}
