import AuthenticationServices
import CryptoKit
import SwiftUI

/// Starts a plan with only a name, or opens one backed up in iCloud Keychain.
///
/// People with a website account sign in through the website instead, so Google and passwords work the same
/// as there. The one-time code that comes back only works together with `verifier`, which never leaves the
/// app until the swap.
struct SignInView: View {
    @Environment(AppModel.self) private var model
    @Environment(\.webAuthenticationSession) private var webAuthenticationSession
    @State private var isWorking = false
    @State private var name = ""
    @State private var backups = PlanBackup.all

    private var trimmedName: String { name.trimmingCharacters(in: .whitespacesAndNewlines) }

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
            ForEach(backups) { backup in
                Button {
                    work { await model.signIn(token: backup.token, guest: backup) }
                } label: {
                    Text("Continue as \(backup.name)")
                        .lineLimit(1)
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)
            }
            if !backups.isEmpty {
                Text("Or start a new plan")
                    .font(.footnote)
                    .foregroundStyle(.secondary)
                    .padding(.top, 8)
            }
            TextField("Your name", text: $name)
                .textContentType(.givenName)
                .submitLabel(.go)
                .onSubmit(start)
                .padding(14)
                .background(.background, in: .rect(cornerRadius: 12))
                .overlay { RoundedRectangle(cornerRadius: 12).stroke(.quaternary) }
            // Only one button stands out: opening the plan they already have, if there is one
            if backups.isEmpty {
                startButton.buttonStyle(.borderedProminent)
            } else {
                startButton.buttonStyle(.bordered)
            }
            if backups.isEmpty {
                Text("New iPhone? A plan backed up in iCloud Keychain can take a few minutes to appear here.")
                    .font(.footnote)
                    .multilineTextAlignment(.center)
                    .foregroundStyle(.secondary)
            }
            Button("I already have an account") { work(signIn) }
                .font(.footnote)
                .padding(.top, 8)
        }
        .disabled(isWorking)
        .padding(24)
        .background(Theme.background.ignoresSafeArea())
        .alert("Couldn't open this plan", isPresented: Binding(get: { model.rejectedPlan != nil }, set: { if !$0 { model.rejectedPlan = nil } }), presenting: model.rejectedPlan) { plan in
            Button("Keep It", role: .cancel) {}
            Button("Remove \(plan.name)'s Plan", role: .destructive) {
                PlanBackup.remove(plan)
                backups = PlanBackup.all
            }
        } message: { _ in
            Text("If you deleted it on another device, remove it here. If not, keep it and try again later. Once removed, it can't be opened again.")
        }
        .task {
            while !Task.isCancelled {
                backups = PlanBackup.all
                try? await Task.sleep(for: .seconds(3))
            }
        }
    }

    private var startButton: some View {
        Button(action: start) {
            Text(isWorking ? "One moment…" : "Start Planning")
                .frame(maxWidth: .infinity)
        }
        .controlSize(.large)
        .disabled(trimmedName.isEmpty)
    }

    private func start() {
        guard !trimmedName.isEmpty else { return }
        // The server allows 100 characters
        work { await model.startPlan(name: String(trimmedName.prefix(100))) }
    }

    /// Runs one thing at a time, so a second tap can't start a second plan.
    private func work(_ action: @escaping () async -> Void) {
        guard !isWorking else { return }
        isWorking = true
        Task {
            await action()
            isWorking = false
        }
    }

    private func signIn() async {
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
