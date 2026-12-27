import PencilKit
import SwiftUI

/// Everything is a fraction of the page, so it scales to any iPad or rotation.
struct PageLayout {
    let size: CGSize
    static let columns = 3, rows = 5

    func cell(_ i: Int) -> CGRect {
        let w = size.width / CGFloat(Self.columns), h = size.height / CGFloat(Self.rows)
        return CGRect(x: CGFloat(i / Self.rows) * w, y: CGFloat(i % Self.rows) * h, width: w, height: h)
    }

    func box(_ i: Int) -> CGRect {
        let c = cell(i)
        return CGRect(x: c.minX + c.width * 0.42, y: c.minY + c.height * 0.1, width: c.width * 0.45, height: c.height * 0.8)
    }

    func index(at p: CGPoint) -> Int? {
        guard CGRect(origin: .zero, size: size).contains(p) else { return nil }
        return Int(p.x / (size.width / CGFloat(Self.columns))) * Self.rows + Int(p.y / (size.height / CGFloat(Self.rows)))
    }
}

/// The printed part of the page: questions and answer boxes.
struct QuestionSheet: View {
    let questions: [Question]
    let size: CGSize

    var body: some View {
        let layout = PageLayout(size: size)
        let font = min(size.width / 3 * 0.105, size.height / 5 * 0.3)
        ZStack(alignment: .topLeading) {
            Color.white
            ForEach(questions.indices, id: \.self) { i in
                let cell = layout.cell(i), box = layout.box(i)
                Text(questions[i].text)
                    .font(.system(size: font, weight: .medium, design: .rounded))
                    .foregroundColor(.black)
                    .lineLimit(1)
                    .frame(width: cell.width * 0.39, alignment: .trailing)
                    .position(x: cell.minX + cell.width * 0.2, y: cell.midY)
                RoundedRectangle(cornerRadius: 10)
                    .strokeBorder(Color(white: 0.6), lineWidth: 1.5)
                    .frame(width: box.width, height: box.height)
                    .position(x: box.midX, y: box.midY)
            }
        }
        .frame(width: size.width, height: size.height)
    }
}

struct InkCanvas: UIViewRepresentable {
    let canvas: PKCanvasView
    let allowFinger: Bool

    func makeUIView(context: Context) -> PKCanvasView {
        canvas.overrideUserInterfaceStyle = .light
        canvas.backgroundColor = .clear
        canvas.isOpaque = false
        canvas.isScrollEnabled = false
        canvas.tool = PKInkingTool(.pen, color: .black, width: 4)
        return canvas
    }

    func updateUIView(_ view: PKCanvasView, context: Context) {
        view.drawingPolicy = allowFinger ? .anyInput : .pencilOnly
    }
}

struct RunningTestView: View {
    @ObservedObject var session: TestSession
    private let tick = Timer.publish(every: 0.1, on: .main, in: .common).autoconnect()
    @State private var now = Date()

    var body: some View {
        let taken = Int(session.secondsTaken(at: now))
        VStack(spacing: 0) {
            HStack {
                Text(String(format: "%d:%02d", taken / 60, taken % 60))
                    .font(.system(size: 44, weight: .bold, design: .rounded).monospacedDigit())
                    .accessibilityLabel("Time taken")
                Spacer()
                Button("Done") { session.finish() }
                    .font(.title2.bold())
                    .buttonStyle(.borderedProminent)
                    .controlSize(.large)
            }
            .padding(.horizontal, 24)
            .padding(.vertical, 8)
            GeometryReader { g in
                let layout = PageLayout(size: g.size)
                ZStack(alignment: .topLeading) {
                    QuestionSheet(questions: session.questions, size: g.size)
                    InkCanvas(canvas: session.canvas, allowFinger: session.allowFinger)
                    ForEach(session.questions.indices, id: \.self) { i in
                        let box = layout.box(i), cell = layout.cell(i)
                        Button { session.clearBox(i) } label: {
                            Image(systemName: "xmark.circle").font(.title2).foregroundColor(.gray).frame(width: 44, height: 44)
                        }
                        .accessibilityLabel("Clear answer \(i + 1)")
                        .position(x: min((box.maxX + cell.maxX) / 2, cell.maxX - 18), y: box.midY)
                    }
                }
                .onAppear { session.pageResized(to: g.size) }
                .onChange(of: g.size) { session.pageResized(to: $0) }
            }
        }
        .disabled(session.stage != .running)
        .overlay {
            if session.stage == .marking {
                ProgressView("Marking…").padding(30).background(.regularMaterial, in: RoundedRectangle(cornerRadius: 16))
            }
        }
        .onReceive(tick) { if session.stage == .running { now = $0 } }
    }
}
