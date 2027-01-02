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
                .task(id: scenePhase) {
                    // While the app is open, pick up others' changes and retry after losing the connection
                    while scenePhase == .active && !Task.isCancelled {
                        await model.refresh()
                        try? await Task.sleep(for: .seconds(20))
                    }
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
                    RecipesView().tabItem { Label("Recipes", systemImage: "book") }
                    ShoppingView().tabItem { Label("Shopping", systemImage: "cart") }
                    RestaurantsView().tabItem { Label("Spots", systemImage: "storefront") }
                    SettingsView().tabItem { Label("Settings", systemImage: "gearshape") }
                }
                // Clear of the tab bar
                .overlay(alignment: .bottom) { UndoBanner().padding(.bottom, 64) }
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
