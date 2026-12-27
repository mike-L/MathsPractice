import PencilKit
import SwiftUI

/// Runs one test from the face-down page to the marked result.
@MainActor
final class TestSession: ObservableObject {
    enum Stage { case home, faceDown, running, marking, results }

    @Published private(set) var stage = Stage.home
    @Published var allowFinger = false
    @Published private(set) var results: [TestResult] = []
    @Published private(set) var current: TestResult?
    @Published private(set) var saveError: String?

    let canvas = PKCanvasView()
    private(set) var questions: [Question] = []
    private(set) var table = 7
    private(set) var order = QuestionOrder.inOrder
    private(set) var started = Date()
    private var pageSize = CGSize.zero
    private let store = ResultStore()

    init() { results = store.loadAll() }

    var stats: ReadingStats { ReadingStats(results) }
    var progress: [TableProgress] { TableProgress.all(from: results) }

    func prepare(table: Int, order: QuestionOrder) {
        self.table = table
        self.order = order
        questions = QuestionMaker.timesTable(table, order: order)
        canvas.drawing = PKDrawing()
        stage = .faceDown
    }

    func flip() {
        started = Date()
        stage = .running
    }

    func goHome() { stage = .home }

    func open(_ result: TestResult) {
        current = result
        stage = .results
    }

    func secondsTaken(at now: Date) -> Double { max(0, now.timeIntervalSince(started)) }

    /// Keeps the writing in its boxes when the iPad is rotated mid-test.
    func pageResized(to size: CGSize) {
        if pageSize.width > 0, pageSize.height > 0, size.width > 0, size.height > 0, size != pageSize, !canvas.drawing.strokes.isEmpty {
            canvas.drawing = canvas.drawing.transformed(using: CGAffineTransform(
                scaleX: size.width / pageSize.width, y: size.height / pageSize.height))
        }
        pageSize = size
    }

    func clearBox(_ index: Int) {
        let layout = PageLayout(size: pageSize)
        canvas.drawing = PKDrawing(strokes: canvas.drawing.strokes.filter {
            layout.index(at: CGPoint(x: $0.renderBounds.midX, y: $0.renderBounds.midY)) != index
        })
    }

    func finish() {
        guard stage == .running else { return }
        let elapsed = secondsTaken(at: Date())
        stage = .marking
        let strokes = canvas.drawing.strokes, layout = PageLayout(size: pageSize)
        let questions = questions, started = started

        var ink = [[Stroke]](repeating: [], count: questions.count)
        var ended = [Double?](repeating: nil, count: questions.count)
        for stroke in strokes {
            guard let i = layout.index(at: CGPoint(x: stroke.renderBounds.midX, y: stroke.renderBounds.midY)),
                  questions.indices.contains(i) else { continue }
            ink[i].append(stroke.path.interpolatedPoints(by: .distance(2)).map { $0.location.applying(stroke.transform) })
            let end = stroke.path.creationDate.timeIntervalSince(started) + (stroke.path.last?.timeOffset ?? 0)
            ended[i] = max(ended[i] ?? 0, end)
        }

        Task {
            let boxes = ink
            let readings = await Task.detached(priority: .userInitiated) { () -> [Reading] in
                let reader = AnswerReader()
                return boxes.map { reader.read($0) }
            }.value
            let answers = questions.indices.map { i -> AnswerRecord in
                var read: Int?, sure = false, kept = boxes[i]
                switch readings[i] {
                case .blank: kept = []
                case .number(let n): read = n; sure = true
                case .unclear(let guess): read = guess
                }
                return AnswerRecord(id: i, question: questions[i], appRead: read, appWasSure: sure,
                                    finishedAt: kept.isEmpty ? nil : ended[i], strokes: kept)
            }
            let result = TestResult(id: UUID(), date: started, table: table, seconds: elapsed, answers: answers, savedOrder: order)
            results.insert(result, at: 0)
            current = result
            save(result)
            stage = .results
        }
    }

    /// Records what was really written. Pass the app's own reading to confirm it.
    func correct(answer index: Int, to value: Int?) {
        guard var result = current else { return }
        result.answers[index].parentRead = value
        update(result)
    }

    func markChecked() {
        guard var result = current, result.needsCheck == 0 else { return }
        result.checked = true
        update(result)
    }

    func files(for result: TestResult) -> [URL] { store.files(for: result) }

    private func update(_ result: TestResult) {
        current = result
        if let i = results.firstIndex(where: { $0.id == result.id }) { results[i] = result }
        save(result)
    }

    private func save(_ result: TestResult) {
        do {
            try store.save(result, image: MarkedPage.png(for: result))
            saveError = nil
        } catch {
            saveError = "This test could not be saved: \(error.localizedDescription)"
        }
    }
}
