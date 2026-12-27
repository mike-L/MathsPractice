import SwiftUI

struct RootView: View {
    @ObservedObject var session: TestSession

    var body: some View {
        Group {
            switch session.stage {
            case .home: HomeView(session: session)
            case .faceDown: FaceDownView(session: session)
            case .running, .marking: RunningTestView(session: session)
            case .results: ResultsView(session: session)
            }
        }
        .preferredColorScheme(.light)
    }
}

struct HomeView: View {
    @ObservedObject var session: TestSession
    @State private var table = 7
    @AppStorage("questionOrder") private var order = QuestionOrder.inOrder

    var body: some View {
        let stats = session.stats
        List {
            Section("New test") {
                Picker("Times table", selection: $table) { ForEach(2...12, id: \.self) { Text("\($0) ×").tag($0) } }
                Picker("Question order", selection: $order) { ForEach(QuestionOrder.allCases, id: \.self) { Text($0.name).tag($0) } }
                    .pickerStyle(.segmented)
                Toggle("Allow writing with a finger", isOn: $session.allowFinger)
                Button("Start") { session.prepare(table: table, order: order) }.font(.title2.bold())
            }
            if !session.progress.isEmpty {
                Section("One-minute goal") {
                    ForEach(session.progress) { p in
                        HStack {
                            Text(p.title)
                            Text(p.bestSeconds.map { "Best time \(TestResult.timeText($0))" } ?? "No test with all answers right yet")
                                .foregroundColor(.secondary)
                            Spacer()
                            if let date = p.goalFirstAchieved {
                                Label("Achieved \(date.formatted(date: .abbreviated, time: .omitted))", systemImage: "star.fill").foregroundColor(.orange)
                            }
                        }
                    }
                }
            }
            Section("Handwriting trial so far") {
                if stats.written == 0 {
                    Text("Take a test, then check its readings to see how the marking is doing.").foregroundColor(.secondary)
                } else {
                    row("Answers checked", stats.written)
                    row("Read correctly", stats.readCorrectly)
                    row("Asked a parent", stats.askedParent)
                    row("Misread without asking", stats.misread)
                }
            }
            if !session.results.isEmpty {
                Section("Past tests") {
                    ForEach(session.results) { r in
                        Button { session.open(r) } label: {
                            HStack {
                                Text(r.title)
                                Text(r.date.formatted(date: .abbreviated, time: .shortened)).foregroundColor(.secondary)
                                Spacer()
                                if !r.checked { Text("Not checked").foregroundColor(.orange) }
                                if r.goalAchieved { Image(systemName: "star.fill").foregroundColor(.orange).accessibilityLabel("Goal achieved") }
                                Text(r.timeText).monospacedDigit()
                                Text("\(r.score)/\(r.answers.count)").bold()
                            }
                        }
                    }
                }
            }
        }
    }

    private func row(_ name: String, _ value: Int) -> some View {
        HStack { Text(name); Spacer(); Text("\(value)").bold() }
    }
}

struct FaceDownView: View {
    @ObservedObject var session: TestSession

    var body: some View {
        VStack(spacing: 24) {
            Button { session.flip() } label: {
                RoundedRectangle(cornerRadius: 20).fill(Color.blue.opacity(0.12))
                    .overlay(RoundedRectangle(cornerRadius: 20).strokeBorder(Color.blue, lineWidth: 3))
                    .overlay(VStack(spacing: 12) {
                        Text("\(session.table) × table").font(.largeTitle.bold())
                        Text(session.order.name).font(.title2.bold())
                        Text("Tap to flip the page and start the timer").font(.title2)
                    })
            }
            Button("Back") { session.goHome() }
        }
        .padding(40)
    }
}

struct ResultsView: View {
    @ObservedObject var session: TestSession
    @State private var fixing: AnswerRecord?
    @State private var typed = ""

    var body: some View {
        if let r = session.current {
            VStack(spacing: 0) {
                HStack(spacing: 20) {
                    Button("Home") { session.goHome() }
                    Text("\(r.score) out of \(r.answers.count)").font(.title.bold())
                    Text(r.timeText).font(.title.bold())
                    if r.goalAchieved { Label("Goal achieved", systemImage: "star.fill").font(.title3.bold()).foregroundColor(.orange) }
                    Spacer()
                    ShareLink(items: session.files(for: r)) { Label("Share", systemImage: "square.and.arrow.up") }
                    if r.checked {
                        Label("Checked", systemImage: "checkmark.seal.fill").foregroundColor(.green)
                    } else {
                        Button("All readings are right") { session.markChecked() }
                            .buttonStyle(.borderedProminent)
                            .disabled(r.needsCheck > 0)
                    }
                }
                .padding()
                if let e = session.saveError { Text(e).foregroundColor(.red).padding(.bottom, 8) }
                Text(r.needsCheck > 0 ? "Tap the orange answers to say what was written."
                                      : "Parent: compare each reading with the handwriting. Tap any that are wrong.")
                    .foregroundColor(.secondary)
                ScrollView {
                    LazyVGrid(columns: [GridItem(.adaptive(minimum: 220), spacing: 12)], spacing: 12) {
                        ForEach(r.answers) { a in
                            Button {
                                typed = (a.parentRead ?? a.appRead).map(String.init) ?? ""
                                fixing = a
                            } label: { AnswerCard(answer: a) }
                            .buttonStyle(.plain)
                            .disabled(a.isBlank)
                        }
                    }
                    .padding()
                }
            }
            .alert("What was written?", isPresented: Binding(get: { fixing != nil }, set: { if !$0 { fixing = nil } }), presenting: fixing) { a in
                TextField("Number", text: $typed).keyboardType(.numberPad)
                Button("Save") { if let n = Int(typed) { session.correct(answer: a.id, to: n) } }
                Button("Cancel", role: .cancel) {}
            } message: { a in
                Text("Enter the number in the handwriting for \(a.question.text), even if it is the wrong answer.")
            }
        }
    }
}

extension AnswerRecord.Mark {
    var color: Color {
        switch self { case .correct: return .green; case .wrong: return .red; case .blank: return .gray; case .check: return .orange }
    }
    var symbol: String {
        switch self { case .correct: return "checkmark"; case .wrong: return "xmark"; case .blank: return "minus"; case .check: return "questionmark" }
    }
}

struct Handwriting: View {
    let strokes: [Stroke]

    var body: some View {
        Canvas { context, size in
            let b = AnswerReader.bounds(strokes)
            guard !b.isNull else { return }
            let s = min((size.width - 12) / max(b.width, 1), (size.height - 12) / max(b.height, 1), 1.5)
            for stroke in strokes {
                var path = Path()
                path.addLines(stroke.map { CGPoint(x: ($0.x - b.midX) * s + size.width / 2, y: ($0.y - b.midY) * s + size.height / 2) })
                context.stroke(path, with: .color(.black), style: StrokeStyle(lineWidth: 4 * s, lineCap: .round, lineJoin: .round))
            }
        }
    }
}

struct AnswerCard: View {
    let answer: AnswerRecord

    private var caption: String {
        if answer.isBlank { return "No answer" }
        if let p = answer.parentRead { return "Parent read \(p)" }
        if answer.appWasSure, let n = answer.appRead { return "Read as \(n)" }
        return answer.appRead.map { "Not sure. Is it \($0)?" } ?? "Could not read"
    }

    var body: some View {
        VStack(spacing: 6) {
            HStack {
                Text(answer.question.text).font(.headline)
                Spacer()
                Image(systemName: answer.mark.symbol).font(.headline).foregroundColor(answer.mark.color)
            }
            Handwriting(strokes: answer.strokes).frame(height: 80)
            HStack {
                Text(caption)
                Spacer()
                if answer.mark == .wrong || answer.mark == .blank { Text("Answer \(answer.question.answer)") }
            }
            .font(.subheadline)
        }
        .foregroundColor(.black)
        .padding(12)
        .background(answer.mark.color.opacity(0.1), in: RoundedRectangle(cornerRadius: 12))
        .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(answer.mark.color, lineWidth: 1.5))
        .contentShape(Rectangle())
    }
}

/// The picture kept as the permanent record of a test.
struct MarkedPage: View {
    let result: TestResult

    var body: some View {
        VStack(alignment: .leading, spacing: 16) {
            Text("\(result.title): \(result.score) out of \(result.answers.count)").font(.largeTitle.bold())
            Text("\(result.date.formatted(date: .long, time: .shortened)), " + "time \(result.timeText)")
                .font(.title3)
            if result.goalAchieved { Label("One-minute goal achieved", systemImage: "star.fill").font(.title2.bold()).foregroundColor(.orange) }
            ForEach(0..<5, id: \.self) { row in
                HStack(spacing: 12) {
                    ForEach(0..<3, id: \.self) { column in AnswerCard(answer: result.answers[column * 5 + row]) }
                }
            }
        }
        .foregroundColor(.black)
        .padding(30)
        .frame(width: 960)
        .background(Color.white)
        .environment(\.colorScheme, .light)
    }

    @MainActor static func png(for result: TestResult) -> Data? {
        let renderer = ImageRenderer(content: MarkedPage(result: result))
        renderer.scale = 2
        return renderer.uiImage?.pngData()
    }
}
