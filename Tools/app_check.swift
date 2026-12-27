import PencilKit
import SwiftUI
// Runs the real app screens on a Mac with simulated Pencil strokes and saves pictures of them.
@main struct Check: App {
    @StateObject var session = TestSession()
    var body: some Scene { WindowGroup { RootView(session: session).task { await run(session) } } }
}
let env = ProcessInfo.processInfo.environment
var failed = 0
func check(_ ok: Bool, _ name: String) { print(ok ? "PASS" : "FAIL", name); if !ok { failed += 1 } }
func pause(_ s: Double) async { try? await Task.sleep(nanoseconds: UInt64(s * 1e9)) }
@MainActor func snap(_ name: String) {
    let w = UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.windows.first }.first!
    let img = UIGraphicsImageRenderer(bounds: w.bounds).image { _ in w.drawHierarchy(in: w.bounds, afterScreenUpdates: true) }
    try! img.pngData()!.write(to: URL(fileURLWithPath: env["OUT"]! + "/\(name).png"))
}
@MainActor func ink(_ n: Int, in box: CGRect) -> [PKStroke] {
    let s = write(n), b = AnswerReader.bounds(s), k = min(box.height * 0.7 / b.height, box.width * 0.8 / b.width)
    return s.map { stroke in
        PKStroke(ink: PKInk(.pen, color: .black), path: PKStrokePath(controlPoints: stroke.enumerated().map { i, p in
            PKStrokePoint(location: CGPoint(x: (p.x - b.midX) * k + box.midX, y: (p.y - b.midY) * k + box.midY), timeOffset: Double(i) * 0.01,
                          size: CGSize(width: 4, height: 4), opacity: 1, force: 1, azimuth: 0, altitude: 1) }, creationDate: Date()))
    }
}
@MainActor func answerAll(_ s: TestSession) {
    let layout = PageLayout(size: s.canvas.bounds.size)
    for i in 0..<15 { s.canvas.drawing.strokes += ink(s.questions[i].answer, in: layout.box(i)) }
}
@MainActor func finishAndConfirm(_ s: TestSession) async {
    s.finish(); for _ in 0..<50 where s.stage != .results { await pause(0.1) }
    for a in s.current!.answers where a.mark == .check { s.correct(answer: a.id, to: a.question.answer) }
    s.markChecked()
}
/// Reads many answers after Apple's Pencil software has smoothed them, as on a real iPad.
@MainActor func bulk() {
    let reader = AnswerReader()
    if let f = env["REPLAY"], let old = try? JSONSerialization.jsonObject(with: Data(contentsOf: URL(fileURLWithPath: f))) as? [String: Any] {
        for a in old["answers"] as! [[String: Any]] {
            let strokes = (a["strokes"] as! [[[Double]]]).map { $0.map { CGPoint(x: $0[0], y: $0[1]) } }, q = a["question"] as! [String: Int]
            print("replay", q["left"]! * q["right"]!, reader.read(strokes))
        }
    }
    rng = Seeded(s: UInt64(env["SEED"]!)!)
    var right = 0, asked = 0, wrong: [String] = []
    for _ in 0..<20 { for a in 2...12 { for b in 1...12 {
        let strokes = ink(a * b, in: CGRect(x: 0, y: 0, width: 199, height: 142)).map { $0.path.interpolatedPoints(by: .distance(2)).map(\.location) }
        switch reader.read(strokes) {
        case .number(a * b): right += 1
        case .number(let n): wrong.append("\(a * b) read as \(n)")
        default: asked += 1
        }
    } } }
    print("bulk seed \(env["SEED"]!): \(right) right, \(asked) ask parent, \(wrong.count) misread", wrong.prefix(12))
    exit(0)
}
@MainActor func run(_ s: TestSession) async {
    let docs = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].path
    guard docs.hasPrefix(env["CFFIXED_USER_HOME"]!) else { print("FAIL documents not redirected: \(docs)"); exit(1) }
    if env["MODE"] == "bulk" { bulk() }
    await pause(1)
    if env["MODE"] == "timeout" {
        s.prepare(table: 8, order: .random); s.flip(); await pause(1); answerAll(s); await pause(60.5)
        check(s.stage == .running, "keeps running past one minute"); snap("7-over-a-minute")
        await finishAndConfirm(s)
        check((s.current?.seconds ?? 0) > 61 && s.current?.allCorrect == true, "time over a minute recorded")
        check(s.current?.goalAchieved == false && s.progress[0].goalFirstAchieved == nil && s.progress[0].bestSeconds != nil, "best time kept, goal not given")
        exit(failed == 0 ? 0 : 1)
    }
    snap("1-home"); s.prepare(table: 7, order: .random); await pause(0.5); snap("2-facedown"); s.flip(); await pause(1)
    let size = s.canvas.bounds.size, layout = PageLayout(size: size)
    print("page size", size)
    for i in 0..<14 { s.canvas.drawing.strokes += ink(i == 2 ? s.questions[i].answer + 1 : s.questions[i].answer, in: layout.box(i)) }
    s.canvas.drawing.strokes += ink(88, in: layout.box(14)); s.clearBox(14)
    check(!s.canvas.drawing.strokes.contains { layout.index(at: CGPoint(x: $0.renderBounds.midX, y: $0.renderBounds.midY)) == 14 }, "clear button empties its box only")
    let small = CGSize(width: 700, height: 900); s.pageResized(to: small)
    check(Set(s.canvas.drawing.strokes.compactMap { PageLayout(size: small).index(at: CGPoint(x: $0.renderBounds.midX, y: $0.renderBounds.midY)) }) == Set(0..<14), "writing follows its box on rotation")
    s.pageResized(to: size); await pause(0.5); snap("3-writing")
    let t0 = Date(); s.finish(); for _ in 0..<200 where s.stage != .results { await pause(0.05) }
    print(String(format: "marking and saving took %.1f s (unoptimised build)", -t0.timeIntervalSinceNow))
    guard let r = s.current, s.stage == .results else { print("FAIL no result"); exit(1) }
    await pause(0.5); snap("4-results")
    print("marks", r.answers.map { "\($0.mark)" }.joined(separator: " "))
    check(r.answers[2].mark == .wrong || r.answers[2].mark == .check, "wrong answer not marked correct"); check(r.answers[14].mark == .blank, "cleared box is blank")
    check(!r.answers.enumerated().contains { $0.offset != 2 && $0.element.mark == .wrong }, "no right answer marked wrong")
    check(r.seconds > 1 && r.seconds < 60 && !r.goalAchieved, "time recorded, no goal with wrong answers")
    for a in r.answers where a.mark == .check { s.correct(answer: a.id, to: a.id == 2 ? a.question.answer + 1 : a.question.answer) }
    s.markChecked(); check(s.current?.checked == true && s.current?.score == 13, "checked score is 13")
    check(s.saveError == nil && s.files(for: r).count == 2, "picture and data saved")
    let again = TestSession(); check(again.results.count == 1 && again.results[0].score == 13 && again.results[0].checked, "result reloads after restart")
    if let f = s.files(for: r).first { try? FileManager.default.copyItem(at: f, to: URL(fileURLWithPath: env["OUT"]! + "/5-saved.png")) }
    await pause(1); s.prepare(table: 7, order: .inOrder); s.flip(); await pause(1); answerAll(s); await pause(0.3); snap("8-in-order"); await finishAndConfirm(s)
    check(s.questions.prefix(12).map(\.right) == Array(1...12) && s.progress.map(\.order) == [.inOrder, .random] && s.progress[1].goalFirstAchieved == nil, "in-order goal kept apart from random")
    check(s.current?.goalAchieved == true && TestSession().progress[0].goalFirstAchieved != nil, "goal achieved and still there after restart")
    await pause(0.5); snap("4-results"); if let f = s.files(for: s.current!).first { try? Data(contentsOf: f).write(to: URL(fileURLWithPath: env["OUT"]! + "/5-saved.png")) }
    s.goHome(); await pause(0.5); snap("6-home-after"); print(failed == 0 ? "ALL PASSED" : "\(failed) FAILED"); exit(failed == 0 ? 0 : 1)
}
