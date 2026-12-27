import SwiftUI

@main
struct MathsTrialApp: App {
    @StateObject private var session = TestSession()
    var body: some Scene {
        WindowGroup { RootView(session: session) }
    }
}
