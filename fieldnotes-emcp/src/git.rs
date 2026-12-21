//! Read-only smart HTTP for clients that add a Git marketplace URL.
use emcp::axum::{
    Router,
    body::Bytes,
    extract::State,
    http::{StatusCode, Uri, header},
    response::{IntoResponse, Response},
    routing::{get, post},
};
use std::{
    io::{self, Cursor, Write},
    path::Path,
    process::{Command, Stdio},
    sync::{Arc, Mutex},
    time::Duration,
};
use tempfile::TempDir;

struct Snapshot {
    bundle: String,
    repo: TempDir,
    tree: Vec<u8>,
}

type Shared = Arc<Mutex<Snapshot>>;

pub fn router(bind: &str) -> Router {
    let snapshot = Snapshot {
        bundle: format!("http://{bind}/marketplace/bundle.zip"),
        repo: tempfile::tempdir().expect("private marketplace Git directory"),
        tree: Vec::new(),
    };
    Router::new()
        .route("/marketplace.git/info/refs", get(advertise))
        .route("/marketplace.git/git-upload-pack", post(upload))
        .with_state(Arc::new(Mutex::new(snapshot)))
}

async fn advertise(State(repo): State<Shared>, uri: Uri) -> Response {
    if uri.query() != Some("service=git-upload-pack") {
        return StatusCode::FORBIDDEN.into_response();
    }
    serve(repo, None).await
}

async fn upload(State(repo): State<Shared>, request: Bytes) -> Response {
    serve(repo, Some(request)).await
}

async fn serve(repo: Shared, request: Option<Bytes>) -> Response {
    let result = tokio::task::spawn_blocking(move || {
        let mut repo = repo
            .lock()
            .map_err(|_| io::Error::other("snapshot unavailable"))?;
        if let Some(request) = request {
            let pack = git(
                repo.repo.path(),
                &["upload-pack", "--stateless-rpc", "."],
                &request,
            )?;
            Ok(("application/x-git-upload-pack-result", pack))
        } else {
            repo.refresh()?;
            let mut refs = b"001e# service=git-upload-pack\n0000".to_vec();
            refs.extend(git(
                repo.repo.path(),
                &["upload-pack", "--stateless-rpc", "--advertise-refs", "."],
                &[],
            )?);
            Ok::<_, io::Error>(("application/x-git-upload-pack-advertisement", refs))
        }
    })
    .await;
    match result {
        Ok(Ok((content, body))) => (
            [
                (header::CONTENT_TYPE, content),
                (header::CACHE_CONTROL, "no-store"),
            ],
            body,
        )
            .into_response(),
        err => {
            eprintln!("Marketplace Git request failed: {err:?}");
            StatusCode::SERVICE_UNAVAILABLE.into_response()
        }
    }
}

impl Snapshot {
    fn refresh(&mut self) -> io::Result<()> {
        // Use only the generated bundle, including eMCP's client manifests. Neither
        // the checkout nor its Git metadata is part of the served repository.
        let bytes = reqwest::blocking::Client::builder()
            .no_proxy()
            .redirect(reqwest::redirect::Policy::none())
            .timeout(Duration::from_secs(10))
            .build()
            .and_then(|c| c.get(&self.bundle).send())
            .and_then(|r| r.error_for_status())
            .and_then(|r| r.bytes())
            .map_err(io::Error::other)?;
        self.sync_tree(&bytes)
    }

    fn sync_tree(&mut self, bytes: &[u8]) -> io::Result<()> {
        let work = tempfile::tempdir()?;
        zip::ZipArchive::new(Cursor::new(bytes))?.extract(work.path())?;
        let repo = self.repo.path();
        if self.tree.is_empty() {
            git(repo, &["init", "--bare", "--initial-branch=main"], &[])?;
        }
        let directory = work
            .path()
            .to_str()
            .ok_or_else(|| io::Error::other("invalid temporary path"))?;
        git(repo, &["--work-tree", directory, "add", "-f", "-A"], &[])?;
        let tree = git(repo, &["write-tree"], &[])?;
        if tree != self.tree {
            git(
                repo,
                &[
                    "--work-tree",
                    directory,
                    "commit",
                    "-m",
                    "Update Fieldnotes marketplace",
                ],
                &[],
            )?;
            self.tree = tree;
        }
        Ok(())
    }
}

fn git(repo: &Path, args: &[&str], input: &[u8]) -> io::Result<Vec<u8>> {
    let mut child = Command::new("git")
        .current_dir(repo)
        .env_clear()
        .env("GIT_CONFIG_NOSYSTEM", "1")
        .env("GIT_CONFIG_GLOBAL", "/dev/null")
        .args([
            "-c",
            "user.name=Fieldnotes",
            "-c",
            "user.email=fieldnotes@example.test",
        ])
        .args(args)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .spawn()?;
    child.stdin.take().unwrap().write_all(input)?;
    let output = child.wait_with_output()?;
    if !output.status.success() {
        return Err(io::Error::other(format!(
            "git exited with {}",
            output.status
        )));
    }
    Ok(output.stdout)
}

#[test]
fn refresh_replaces_removed_files_without_committing_identical_trees() -> io::Result<()> {
    fn bundle(name: &str) -> io::Result<Vec<u8>> {
        let mut zip = zip::ZipWriter::new(Cursor::new(Vec::new()));
        zip.start_file(name, zip::write::SimpleFileOptions::default())?;
        zip.write_all(b"sample")?;
        Ok(zip.finish()?.into_inner())
    }
    let mut snapshot = Snapshot {
        bundle: String::new(),
        repo: tempfile::tempdir()?,
        tree: Vec::new(),
    };
    snapshot.sync_tree(&bundle("first")?)?;
    snapshot.sync_tree(&bundle("first")?)?;
    snapshot.sync_tree(&bundle("second")?)?;
    let repo = snapshot.repo.path();
    assert_eq!(git(repo, &["rev-list", "--count", "HEAD"], &[])?, b"2\n");
    assert_eq!(
        git(repo, &["ls-tree", "--name-only", "HEAD"], &[])?,
        b"second\n"
    );
    Ok(())
}
