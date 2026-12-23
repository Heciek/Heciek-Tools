//! Uruchamianie programów pomocniczych (yt-dlp, FFmpeg) bez okna konsoli
//! i z pewnością, że znikną razem z aplikacją.
use std::io;
use std::process::{Child, Command};

pub struct Proces {
    pub dziecko: Child,
    #[cfg(windows)]
    grupa: Option<win::Grupa>,
}

/// Polecenie, które nie otwiera okna konsoli i nie zabiera mocy innym programom.
pub fn polecenie(program: impl AsRef<std::ffi::OsStr>) -> Command {
    #[allow(unused_mut)]
    let mut c = Command::new(program);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        // CREATE_NO_WINDOW | BELOW_NORMAL_PRIORITY_CLASS
        c.creation_flags(0x0800_0000 | 0x0000_4000);
    }
    #[cfg(unix)]
    {
        use std::os::unix::process::CommandExt;
        c.process_group(0);
    }
    c
}

pub fn uruchom(c: &mut Command) -> io::Result<Proces> {
    let dziecko = c.spawn()?;
    #[cfg(windows)]
    let grupa = win::Grupa::nowa(&dziecko);
    Ok(Proces {
        dziecko,
        #[cfg(windows)]
        grupa,
    })
}

/// Uchwyt, którym inny wątek może wstrzymać lub zakończyć proces.
#[derive(Clone, Copy)]
pub struct Uchwyt {
    pid: u32,
    #[cfg(windows)]
    grupa: isize,
}

impl Proces {
    pub fn uchwyt(&self) -> Uchwyt {
        Uchwyt {
            pid: self.dziecko.id(),
            #[cfg(windows)]
            grupa: self.grupa.as_ref().map_or(0, |g| g.0),
        }
    }
}

#[cfg(unix)]
impl Uchwyt {
    fn sygnal(self, s: i32) {
        unsafe { libc::kill(-(self.pid as i32), s) };
    }
    pub fn zabij(self) {
        self.sygnal(libc::SIGCONT);
        self.sygnal(libc::SIGKILL);
    }
    pub fn wstrzymaj(self) {
        self.sygnal(libc::SIGSTOP);
    }
    pub fn wznow(self) {
        self.sygnal(libc::SIGCONT);
    }
}

#[cfg(windows)]
impl Uchwyt {
    pub fn zabij(self) {
        win::zabij(self.pid, self.grupa);
    }
    pub fn wstrzymaj(self) {
        win::stan(self.pid, true);
    }
    pub fn wznow(self) {
        win::stan(self.pid, false);
    }
}

#[cfg(windows)]
mod win {
    use std::os::windows::io::AsRawHandle;
    use std::process::Child;
    use windows::Win32::Foundation::{CloseHandle, HANDLE};
    use windows::Win32::System::JobObjects::*;
    use windows::Win32::System::Threading::{OpenProcess, TerminateProcess, PROCESS_SUSPEND_RESUME, PROCESS_TERMINATE};

    #[link(name = "ntdll")]
    extern "system" {
        fn NtSuspendProcess(h: HANDLE) -> i32;
        fn NtResumeProcess(h: HANDLE) -> i32;
    }

    /// Grupa procesów systemu Windows. Zamknięcie grupy kończy wszystkie jej procesy.
    pub struct Grupa(pub isize);

    impl Grupa {
        pub fn nowa(d: &Child) -> Option<Self> {
            unsafe {
                let h = CreateJobObjectW(None, None).ok()?;
                let mut i = JOBOBJECT_EXTENDED_LIMIT_INFORMATION::default();
                i.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;
                let _ = SetInformationJobObject(h, JobObjectExtendedLimitInformation, &i as *const _ as *const _, std::mem::size_of_val(&i) as u32);
                if AssignProcessToJobObject(h, HANDLE(d.as_raw_handle())).is_err() {
                    let _ = CloseHandle(h);
                    return None;
                }
                Some(Self(h.0 as isize))
            }
        }
    }

    impl Drop for Grupa {
        fn drop(&mut self) {
            unsafe {
                let _ = CloseHandle(HANDLE(self.0 as *mut _));
            }
        }
    }

    pub fn zabij(pid: u32, grupa: isize) {
        unsafe {
            if grupa != 0 && TerminateJobObject(HANDLE(grupa as *mut _), 1).is_ok() {
                return;
            }
            if let Ok(h) = OpenProcess(PROCESS_TERMINATE, false, pid) {
                let _ = TerminateProcess(h, 1);
                let _ = CloseHandle(h);
            }
        }
    }

    pub fn stan(pid: u32, stop: bool) {
        unsafe {
            if let Ok(h) = OpenProcess(PROCESS_SUSPEND_RESUME, false, pid) {
                let _ = if stop { NtSuspendProcess(h) } else { NtResumeProcess(h) };
                let _ = CloseHandle(h);
            }
        }
    }
}
