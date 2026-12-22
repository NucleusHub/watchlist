import Foundation
import WatchlistPluginKit

/// The app's own link to a title. Time saved while playing a file from the server is kept under it, as on the web.
enum LocalLink {
    struct Spot: Hashable {
        /// Nil for a movie.
        let episode: PluginTitle.Episode?
    }

    static func url(origin: URL, itemID: String, episode: PluginTitle.Episode?) -> String {
        let play = episode.map { "s\($0.season)e\($0.episode)" } ?? "movie"
        let root = origin.absoluteString.hasSuffix("/") ? String(origin.absoluteString.dropLast()) : origin.absoluteString
        return "\(root)/watchlist/?item=\(itemID)&play=\(play)"
    }

    /// Nil for any other link.
    static func parse(_ url: String) -> Spot? {
        guard let c = URLComponents(string: url), c.path == "/watchlist/", let items = c.queryItems,
              items.contains(where: { $0.name == "item" }), let play = items.first(where: { $0.name == "play" })?.value else { return nil }
        if play == "movie" { return Spot(episode: nil) }
        guard let m = play.wholeMatch(of: /s(\d+)e(\d+)/), let season = Int(m.1), let episode = Int(m.2) else { return nil }
        return Spot(episode: .init(season: season, episode: episode))
    }
}

extension Playback {
    /// Saved by the player for files on the server, so there's no web page to go back to.
    var isLocal: Bool { LocalLink.parse(url) != nil }
}
