import Foundation

/// Each test is a folder in the app's Documents holding result.json and test.png.
struct ResultStore {
    private let root = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
        .appendingPathComponent("MathsTests", isDirectory: true)

    private func folder(for r: TestResult) -> URL {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: "UTC")
        f.dateFormat = "yyyy-MM-dd_HHmmss"
        return root.appendingPathComponent("\(f.string(from: r.date))Z_\(r.table)-times-table\(r.order == .inOrder ? "-in-order" : "")", isDirectory: true)
    }

    func files(for r: TestResult) -> [URL] {
        ["test.png", "result.json"].map { folder(for: r).appendingPathComponent($0) }
            .filter { FileManager.default.fileExists(atPath: $0.path) }
    }

    func save(_ r: TestResult, image: Data?) throws {
        let dir = folder(for: r)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let e = JSONEncoder()
        e.dateEncodingStrategy = .iso8601
        e.outputFormatting = [.sortedKeys]
        try e.encode(r).write(to: dir.appendingPathComponent("result.json"), options: .atomic)
        guard let image else { throw CocoaError(.fileWriteUnknown) }
        try image.write(to: dir.appendingPathComponent("test.png"), options: .atomic)
    }

    func loadAll() -> [TestResult] {
        let d = JSONDecoder()
        d.dateDecodingStrategy = .iso8601
        let dirs = (try? FileManager.default.contentsOfDirectory(at: root, includingPropertiesForKeys: nil)) ?? []
        return dirs.compactMap { try? d.decode(TestResult.self, from: Data(contentsOf: $0.appendingPathComponent("result.json"))) }
            .sorted { $0.date > $1.date }
    }
}
