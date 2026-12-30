import AuthenticationServices
import CryptoKit
import SwiftUI

/// Signs in through the website, so Google and passwords work the same as there. The one-time code that
/// comes back only works together with `verifier`, which never leaves the app until the swap.
struct SignInView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.webAuthenticationSession) private var webAuthenticationSession
    @State private var isWorking = false

    var body: some View {
        VStack(spacing: 12) {
            Spacer()
            Image(systemName: "fork.knife")
                .font(.system(size: 56))
                .foregroundStyle(Theme.accent)
                .accessibilityHidden(true)
            Text("Dinner Table")
                .font(Theme.display(.largeTitle))
            Text("Tonight's dinner and your shopping list, always with you.")
                .multilineTextAlignment(.center)
                .foregroundStyle(.secondary)
            Spacer()
            Button {
                Task { await signIn() }
            } label: {
                Text(isWorking ? "Signing in…" : "Sign In")
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            .controlSize(.large)
            .disabled(isWorking)
        }
        .padding(24)
        .background(Theme.background)
    }

    private func signIn() async {
        isWorking = true
        defer { isWorking = false }
        let verifier = Self.randomVerifier()
        let challenge = Data(SHA256.hash(data: Data(verifier.utf8))).base64URL
        let url = AppConfig.baseURL
            .appending(path: "app/connect")
            .appending(queryItems: [URLQueryItem(name: "challenge", value: challenge)])
        do {
            let callback = try await webAuthenticationSession.authenticate(using: url, callbackURLScheme: AppConfig.callbackScheme)
            let items = URLComponents(url: callback, resolvingAgainstBaseURL: false)?.queryItems
            guard let code = items?.first(where: { $0.name == "code" })?.value else { throw URLError(.badServerResponse) }
            await model.signIn(token: try await API().redeem(code: code, verifier: verifier))
        } catch let error as ASWebAuthenticationSessionError where error.code == .canceledLogin {
            // Closed the sheet
        } catch let error as APIError {
            model.errorMessage = error.localizedDescription
        } catch {
            model.errorMessage = "Couldn't sign in. Check your connection and try again."
        }
    }

    private static func randomVerifier() -> String {
        SymmetricKey(size: .bits256).withUnsafeBytes { Data($0) }.base64URL
    }
}

private extension Data {
    var base64URL: String {
        base64EncodedString()
            .replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
    }
}
