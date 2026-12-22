import NucleusPlugins
import SwiftUI

/// Where the app's own player left a title, and how far the person is in it.
public struct PluginProgress: Hashable, Sendable {
    /// The episode the saved time belongs to; nil for a movie.
    public let episode: PluginTitle.Episode?
    /// Nil when nothing was left unfinished in the app's own player.
    public let resume: PluginTitle.Resume?
    /// Watched episodes by season number.
    public let watched: [Int: Int]

    public init(episode: PluginTitle.Episode? = nil, resume: PluginTitle.Resume? = nil, watched: [Int: Int] = [:]) {
        self.episode = episode
        self.resume = resume
        self.watched = watched
    }
}

/// The server answered a plugin's request with an error.
public struct PluginServerError: Error, Hashable, Sendable {
    public let status: Int
    /// The `code` in the response, when the plugin's routes sent one.
    public let code: String?

    public init(status: Int, code: String?) {
        self.status = status
        self.code = code
    }
}

public extension ExtensionPoint where Contribution == any ItemSection {
    /// Ways to play a title, right under its buttons. A section that can play it calls `context.offerPlay`.
    static var playSections: Self { .init("watchlist.playSections") }
}
