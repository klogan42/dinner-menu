import SwiftUI

struct SettingsView: View {
    @Environment(AppModel.self) private var model
    @State private var isConfirming = false
    @State private var isConfirmingDelete = false
    @State private var isDeleting = false
    @State private var isRenaming = false
    @State private var newName = ""
    @AppStorage(PhotoSharing.key) private var sendsPhotos: Bool?

    private var isGuest: Bool { model.guest != nil }
    private var name: String { model.guest?.name ?? model.account?.name ?? "" }

    var body: some View {
        NavigationStack {
            List {
                if isGuest || model.account != nil { accountSection }
                Section {
                    NavigationLink { HouseholdView() } label: { Label("Household", systemImage: "person.2") }
                } footer: {
                    Text("Share one plan, recipe collection and shopping list.")
                }
                if !RecipeScan.canUseAppleModel {
                    Section {
                        Toggle("Read Photos with Claude", isOn: Binding { sendsPhotos ?? false } set: { sendsPhotos = $0 })
                    } footer: {
                        Text(PhotoSharing.explanation)
                    }
                }
                Section {
                    NavigationLink("Tips") { TipsView() }
                    Link("Support and Feedback", destination: AppConfig.baseURL.appending(path: "support"))
                    Link("Privacy Policy", destination: AppConfig.baseURL.appending(path: "privacy"))
                    Link("Terms of Service", destination: AppConfig.baseURL.appending(path: "terms"))
                    if !isGuest { Link("Open the Website", destination: AppConfig.baseURL) }
                }
                Section {
                    Button("Sign Out", role: .destructive) { isConfirming = true }
                        .confirmationDialog("Sign out of Dinner Table?", isPresented: $isConfirming, titleVisibility: .visible) {
                            Button("Sign Out", role: .destructive) { Task { await model.signOut() } }
                        } message: {
                            if isGuest { Text("Your plan is kept. You can open it again from the start screen.") }
                        }
                } footer: {
                    if model.unsentCount > 0 { Text("Shopping changes that haven't synced will be lost.") }
                }
                deleteSection
            }
            .scrollContentBackground(.hidden)
            .background(Theme.background.ignoresSafeArea())
            .navigationTitle("Settings")
            .task { await model.loadAccount() }
            .alert("Your Name", isPresented: $isRenaming) {
                TextField("Name", text: $newName).textContentType(.name)
                Button("Save") {
                    // The server allows 100 characters
                    let name = String(newName.trimmingCharacters(in: .whitespacesAndNewlines).prefix(100))
                    if !name.isEmpty { Task { await model.rename(to: name) } }
                }
                Button("Cancel", role: .cancel) {}
            } message: {
                Text("People you share a plan with see this.")
            }
        }
    }

    private var accountSection: some View {
        Section {
            Button {
                newName = name
                isRenaming = true
            } label: {
                LabeledContent("Name") {
                    HStack(spacing: 6) {
                        Text(name)
                        Image(systemName: "pencil").foregroundStyle(Theme.accent).accessibilityHidden(true)
                    }
                }
            }
            .foregroundStyle(.primary)
            .accessibilityHint("Changes your name")
            if let email = model.account?.email { LabeledContent("Email", value: email) }
        } footer: {
            if isGuest {
                Text("With iCloud Keychain turned on, your plan will be waiting on your next iPhone. Check it in iPhone Settings, under your name, then iCloud. Without it, losing this iPhone means losing your plan.")
            }
        }
    }

    private var deleteSection: some View {
        Section {
            Button(isDeleting ? "Deleting…" : isGuest ? "Delete My Plan" : "Delete Account", role: .destructive) { isConfirmingDelete = true }
                .disabled(isDeleting)
                .confirmationDialog(isGuest ? "Delete your plan?" : "Delete your account?", isPresented: $isConfirmingDelete, titleVisibility: .visible) {
                    Button("Delete Everything", role: .destructive) {
                        isDeleting = true
                        Task {
                            await model.deleteAccount()
                            isDeleting = false
                        }
                    }
                } message: {
                    Text("Your recipes, restaurants, dinner history and shopping list will be gone from \(isGuest ? "all your devices" : "the app and the website"). A plan you share stays with the others. This can't be undone.")
                }
        }
    }
}
