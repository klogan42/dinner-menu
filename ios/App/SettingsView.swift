import SwiftUI

struct SettingsView: View {
    @Environment(AppModel.self) private var model
    @State private var isConfirming = false

    var body: some View {
        NavigationStack {
            List {
                Section {
                    Link("Open the Website", destination: AppConfig.baseURL)
                    Link("Account and Household", destination: AppConfig.baseURL.appending(path: "account"))
                } footer: {
                    Text("Edit recipes, plan further ahead, invite your household, or delete your account on the website.")
                }
                Section {
                    Button("Sign Out", role: .destructive) { isConfirming = true }
                        .confirmationDialog("Sign out of Dinner Table?", isPresented: $isConfirming, titleVisibility: .visible) {
                            Button("Sign Out", role: .destructive) { Task { await model.signOut() } }
                        }
                } footer: {
                    if model.unsentCount > 0 { Text("Shopping changes that haven't synced will be lost.") }
                }
            }
            .scrollContentBackground(.hidden)
            .background(Theme.background.ignoresSafeArea())
            .navigationTitle("Settings")
        }
    }
}
