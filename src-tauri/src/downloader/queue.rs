//! The cancel state of Release queues and the Episodes they run.
//!
//! A Release download is one queue that walks its Episodes serially: the queue
//! owns the flag it checks between them. `cancel_all` stops every queue, while
//! cancelling one Episode leaves the rest of its Release queued. Starting a
//! Release that is already queued supersedes the older queue, so one Release
//! never has two queues downloading out of reach of each other.

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

#[derive(Default)]
pub struct DownloadQueue {
    releases: Mutex<HashMap<i64, Arc<AtomicBool>>>,
    episodes: Mutex<HashMap<String, Arc<AtomicBool>>>,
}

/// A running Release queue, handed out by [`DownloadQueue::begin_release`].
pub struct ReleaseTicket {
    release_id: i64,
    cancel: Arc<AtomicBool>,
}

/// An Episode task registered in the queue, handed out by
/// [`DownloadQueue::begin_episode`].
pub struct EpisodeTicket {
    episode_id: String,
    cancel: Arc<AtomicBool>,
}

impl DownloadQueue {
    pub fn new() -> Self {
        Self::default()
    }

    /// Registers a whole-Release download and hands back the ticket its queue
    /// checks between Episodes. Starting a Release that is already queued stops
    /// the older queue.
    pub fn begin_release(&self, release_id: i64) -> ReleaseTicket {
        let cancel = Arc::new(AtomicBool::new(false));
        let mut releases = self.releases.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(previous) = releases.insert(release_id, cancel.clone()) {
            previous.store(true, Ordering::Relaxed);
        }
        ReleaseTicket { release_id, cancel }
    }

    /// Drops the registration once the queue has run out of Episodes or was
    /// cancelled, so a later `cancel_all` cannot mark a finished Release.
    pub fn end_release(&self, ticket: &ReleaseTicket) {
        let mut releases = self.releases.lock().unwrap_or_else(|e| e.into_inner());
        if releases
            .get(&ticket.release_id)
            .is_some_and(|current| Arc::ptr_eq(current, &ticket.cancel))
        {
            releases.remove(&ticket.release_id);
        }
    }

    /// Registers the Episode task that is starting. A previous task for the
    /// same Episode is told to stop first, so two writes never share a folder.
    pub fn begin_episode(&self, episode_id: &str) -> EpisodeTicket {
        let cancel = Arc::new(AtomicBool::new(false));
        let mut episodes = self.episodes.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(previous) = episodes.insert(episode_id.to_string(), cancel.clone()) {
            previous.store(true, Ordering::Relaxed);
        }
        EpisodeTicket {
            episode_id: episode_id.to_string(),
            cancel,
        }
    }

    /// Drops the Episode task once it reached a terminal state. A task that was
    /// already cancelled from outside is simply not there anymore.
    pub fn end_episode(&self, ticket: &EpisodeTicket) {
        let mut episodes = self.episodes.lock().unwrap_or_else(|e| e.into_inner());
        if episodes
            .get(&ticket.episode_id)
            .is_some_and(|current| Arc::ptr_eq(current, &ticket.cancel))
        {
            episodes.remove(&ticket.episode_id);
        }
    }

    /// Stops one Episode and leaves its Release queue running.
    pub fn cancel_episode(&self, episode_id: &str) -> Option<EpisodeTicket> {
        let mut episodes = self.episodes.lock().unwrap_or_else(|e| e.into_inner());
        let cancel = episodes.remove(episode_id)?;
        cancel.store(true, Ordering::Relaxed);
        Some(EpisodeTicket {
            episode_id: episode_id.to_string(),
            cancel,
        })
    }

    /// Stops every Release queue and every Episode task, returning the tasks
    /// the caller still has to report as cancelled.
    pub fn cancel_all(&self) -> Vec<EpisodeTicket> {
        for cancel in self
            .releases
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .values()
        {
            cancel.store(true, Ordering::Relaxed);
        }

        let mut episodes = self.episodes.lock().unwrap_or_else(|e| e.into_inner());
        episodes
            .drain()
            .map(|(episode_id, cancel)| {
                cancel.store(true, Ordering::Relaxed);
                EpisodeTicket { episode_id, cancel }
            })
            .collect()
    }
}

impl ReleaseTicket {
    pub fn is_cancelled(&self) -> bool {
        self.cancel.load(Ordering::Relaxed)
    }
}

impl EpisodeTicket {
    pub fn episode_id(&self) -> &str {
        &self.episode_id
    }

    pub fn is_cancelled(&self) -> bool {
        self.cancel.load(Ordering::Relaxed)
    }

    /// The flag the download pipeline polls; a handle, not a second source of
    /// truth, so cancelling through the queue reaches a running pipeline.
    pub fn cancel_flag(&self) -> Arc<AtomicBool> {
        self.cancel.clone()
    }
}
