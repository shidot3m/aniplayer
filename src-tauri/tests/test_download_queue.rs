//! The download queue's cancellation contract, at the `DownloadQueue` seam.
//!
//! A release download is one queue that walks its episodes one at a time, so
//! "cancel everything" has to reach the queue and not only the episode running
//! at that moment. Prior art: `test_hls_playlist` for the pipeline itself and
//! `test_startup` for the store.

use aniplayer_lib::downloader::DownloadQueue;

#[test]
fn cancel_all_stops_the_queued_release_as_well_as_the_running_episode() {
    let queue = DownloadQueue::new();
    let release = queue.begin_release(10337);
    let episode = queue.begin_episode("episode-3");

    assert!(
        !release.is_cancelled(),
        "a release queue that has just started is not cancelled"
    );

    queue.cancel_all();

    assert!(
        release.is_cancelled(),
        "cancel all must stop the release queue, not only the episode running at that moment"
    );
    assert!(
        episode.is_cancelled(),
        "the episode task running inside the queue is stopped too"
    );
}

#[test]
fn cancelling_one_episode_leaves_the_rest_of_the_release_queued() {
    let queue = DownloadQueue::new();
    let release = queue.begin_release(10337);
    queue.begin_episode("episode-3");
    let queued = queue.begin_episode("episode-4");

    let cancelled = queue
        .cancel_episode("episode-3")
        .expect("the running episode is registered");

    assert!(cancelled.is_cancelled(), "the requested episode stops");
    assert!(
        !release.is_cancelled(),
        "cancelling a single Episode must not abandon the Episodes still queued behind it"
    );
    assert!(
        !queued.is_cancelled(),
        "the Episodes queued behind the cancelled one keep going"
    );
}

#[test]
fn starting_a_release_twice_stops_the_older_queue() {
    let queue = DownloadQueue::new();
    let first = queue.begin_release(10337);

    let second = queue.begin_release(10337);

    assert!(
        first.is_cancelled(),
        "the superseded queue must be told to stop, or it keeps downloading out of reach of cancel all"
    );
    assert!(
        !second.is_cancelled(),
        "the queue that just started is the live one"
    );

    queue.cancel_all();

    assert!(second.is_cancelled(), "cancel all reaches the live queue");
}

#[test]
fn starting_the_same_episode_twice_stops_the_older_task() {
    let queue = DownloadQueue::new();
    let first = queue.begin_episode("episode-3");

    let second = queue.begin_episode("episode-3");

    assert!(
        first.is_cancelled(),
        "two tasks writing one episode folder would corrupt it; the older one stops"
    );
    assert!(
        !second.is_cancelled(),
        "the task that just started is the live one"
    );
}

#[test]
fn a_finished_release_is_not_cancelled_by_a_later_queue_wipe() {
    let queue = DownloadQueue::new();
    let finished = queue.begin_release(10337);
    queue.end_release(&finished);

    let next = queue.begin_release(20001);
    queue.cancel_all();

    assert!(next.is_cancelled(), "the running release must be cancelled");
    assert!(
        !finished.is_cancelled(),
        "a release that already ended must not be re-cancelled by a later wipe"
    );
}
