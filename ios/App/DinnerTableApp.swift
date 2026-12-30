import SwiftUI

@main
struct DinnerTableApp: App {
    @State private var model = AppModel()
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(model)
                .tint(Theme.accent)
                .onChange(of: scenePhase, initial: true) {
                    if scenePhase == .active { Task { await model.refresh() } }
                }
        }
    }
}

struct RootView: View {
    @Environment(AppModel.self) private var model

    var body: some View {
        @Bindable var model = model
        Group {
            if model.isSignedIn {
                TabView {
                    PlanView().tabItem { Label("Dinner", systemImage: "fork.knife") }
                    ShoppingView().tabItem { Label("Shopping", systemImage: "cart") }
                    SettingsView().tabItem { Label("Settings", systemImage: "gearshape") }
                }
            } else {
                SignInView()
            }
        }
        .alert("Dinner Table", isPresented: Binding(get: { model.errorMessage != nil }, set: { if !$0 { model.errorMessage = nil } })) {
            Button("OK", role: .cancel) {}
        } message: {
            Text(model.errorMessage ?? "")
        }
    }
}
