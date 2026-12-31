import SwiftUI

struct SettingsView: View {
    @Environment(AppModel.self) private var model
    @State private var isConfirming = false
    @State private var isConfirmingDelete = false
    @State private var isDeleting = false
    @AppStorage(PhotoSharing.key) private var sendsPhotos: Bool?

    var body: some View {
        NavigationStack {
            List {
                if let guest = model.guest {
                    Section {
                        LabeledContent("Name", value: guest.name)
                    } footer: {
                        Text("With iCloud Keychain turned on, your plan will be waiting on your next iPhone. Check it in iPhone Settings, under your name, then iCloud. Without it, losing this iPhone means losing your plan.")
                    }
                } else {
                    websiteSection
                }
                if !RecipeScan.canUseAppleModel {
                    Section {
                        Toggle("Read Photos with Claude", isOn: Binding { sendsPhotos ?? false } set: { sendsPhotos = $0 })
                    } footer: {
                        Text(PhotoSharing.explanation)
                    }
                }
                Section {
                    Button("Sign Out", role: .destructive) { isConfirming = true }
                        .confirmationDialog("Sign out of Dinner Table?", isPresented: $isConfirming, titleVisibility: .visible) {
                            Button("Sign Out", role: .destructive) { Task { await model.signOut() } }
                        } message: {
                            if model.guest != nil { Text("Your plan is kept. You can open it again from the start screen.") }
                        }
                } footer: {
                    if model.unsentCount > 0 { Text("Shopping changes that haven't synced will be lost.") }
                }
                if model.guest != nil {
                    Section {
                        Button(isDeleting ? "Deleting…" : "Delete My Plan", role: .destructive) { isConfirmingDelete = true }
                            .disabled(isDeleting)
                            .confirmationDialog("Delete your plan?", isPresented: $isConfirmingDelete, titleVisibility: .visible) {
                                Button("Delete Everything", role: .destructive) {
                                    isDeleting = true
                                    Task {
                                        await model.deletePlan()
                                        isDeleting = false
                                    }
                                }
                            } message: {
                                Text("Your recipes, dinner history and shopping list will be gone from all your devices. This can't be undone.")
                            }
                    }
                }
            }
            .scrollContentBackground(.hidden)
            .background(Theme.background.ignoresSafeArea())
            .navigationTitle("Settings")
        }
    }

    private var websiteSection: some View {
        Section {
            Link("Open the Website", destination: AppConfig.baseURL)
            Link("Account and Household", destination: AppConfig.baseURL.appending(path: "account"))
        } footer: {
            Text("Plan further ahead, invite your household, or delete your account on the website.")
        }
    }
}
