//! A local named pipe whose owner and only allowed SID are the process token's user.
use std::ffi::{c_void, CStr};
use std::io::{self, ErrorKind};
use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle};
use std::ptr::null_mut;

use tokio::net::windows::named_pipe::{
    ClientOptions, NamedPipeClient, NamedPipeServer, ServerOptions,
};
use windows_sys::Win32::Foundation::{LocalFree, ERROR_NO_DATA, ERROR_PIPE_BUSY};
use windows_sys::Win32::Security::Authorization::{
    ConvertSidToStringSidA, ConvertStringSecurityDescriptorToSecurityDescriptorW, GetSecurityInfo,
    SDDL_REVISION_1, SE_KERNEL_OBJECT,
};
use windows_sys::Win32::Security::{
    GetTokenInformation, TokenUser, OWNER_SECURITY_INFORMATION, PSID, SECURITY_ATTRIBUTES,
    TOKEN_QUERY, TOKEN_USER,
};
use windows_sys::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};

struct Local(*mut c_void);
impl Drop for Local {
    fn drop(&mut self) {
        // SAFETY: the conversion and security APIs allocate their results with LocalAlloc.
        unsafe {
            LocalFree(self.0);
        }
    }
}

fn sid_string(sid: PSID) -> io::Result<String> {
    if sid.is_null() {
        return Err(ErrorKind::PermissionDenied.into());
    }
    // SAFETY: owner and token buffers stay alive through conversion. The returned SID
    // string is NUL-terminated ASCII and copied before releasing its allocation.
    unsafe {
        let mut text = null_mut();
        if ConvertSidToStringSidA(sid, &mut text) == 0 {
            return Err(io::Error::last_os_error());
        }
        let _owned = Local(text.cast());
        CStr::from_ptr(text.cast())
            .to_str()
            .map(String::from)
            .map_err(|_| ErrorKind::InvalidData.into())
    }
}

fn user() -> io::Result<String> {
    // SAFETY: the token handle is uniquely owned. The aligned buffer fits TOKEN_USER
    // and SECURITY_MAX_SID_SIZE, and is only inspected after a successful call.
    unsafe {
        let mut handle = null_mut();
        if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut handle) == 0 {
            return Err(io::Error::last_os_error());
        }
        let token = OwnedHandle::from_raw_handle(handle);
        let mut data = [0usize; 64];
        let mut used = 0;
        if GetTokenInformation(
            token.as_raw_handle(),
            TokenUser,
            data.as_mut_ptr().cast(),
            size_of_val(&data) as u32,
            &mut used,
        ) == 0
        {
            return Err(io::Error::last_os_error());
        }
        sid_string((*data.as_ptr().cast::<TOKEN_USER>()).User.Sid)
    }
}

fn address(profile: &str, sid: &str) -> String {
    format!(r"\\.\pipe\sidekyk-{sid}-{profile}")
}

pub(super) async fn connect(profile: &str) -> io::Result<NamedPipeClient> {
    let sid = user()?;
    let name = address(profile, &sid);
    let mut options = ClientOptions::new();
    options.security_qos_flags(0);
    // The listener creates the next instance after a connection. Wait only
    // before opening a handle, never replay a request after sending data.
    let pipe = loop {
        match options.open(&name) {
            Err(e) if e.raw_os_error() == Some(ERROR_PIPE_BUSY as i32) => {
                tokio::time::sleep(std::time::Duration::from_millis(5)).await;
            }
            result => break result?,
        }
    };
    verify_owner(&pipe, &sid)?;
    Ok(pipe)
}

fn verify_owner(pipe: &NamedPipeClient, sid: &str) -> io::Result<()> {
    // SAFETY: the owner points into the returned descriptor, owned until after
    // comparing the two SIDs. No bytes are exchanged before this check.
    unsafe {
        let mut owner = null_mut();
        let mut descriptor = null_mut();
        let error = GetSecurityInfo(
            pipe.as_raw_handle(),
            SE_KERNEL_OBJECT,
            OWNER_SECURITY_INFORMATION,
            &mut owner,
            null_mut(),
            null_mut(),
            null_mut(),
            &mut descriptor,
        );
        if error != 0 {
            return Err(io::Error::from_raw_os_error(error as i32));
        }
        let _owned = Local(descriptor);
        if sid_string(owner)? != sid {
            return Err(ErrorKind::PermissionDenied.into());
        }
    }
    Ok(())
}

fn instance(profile: &str, first: bool) -> io::Result<NamedPipeServer> {
    let sid = user()?;
    let sddl: Vec<u16> = format!("O:{sid}D:P(A;;GA;;;{sid})\0")
        .encode_utf16()
        .collect();
    // SAFETY: the system copies the descriptor while creating the pipe. Both
    // the attributes and the allocation they name live until the call returns.
    unsafe {
        let mut descriptor = null_mut();
        if ConvertStringSecurityDescriptorToSecurityDescriptorW(
            sddl.as_ptr(),
            SDDL_REVISION_1,
            &mut descriptor,
            null_mut(),
        ) == 0
        {
            return Err(io::Error::last_os_error());
        }
        let _owned = Local(descriptor);
        let mut attrs = SECURITY_ATTRIBUTES {
            nLength: size_of::<SECURITY_ATTRIBUTES>() as u32,
            lpSecurityDescriptor: descriptor,
            bInheritHandle: 0,
        };
        ServerOptions::new()
            .first_pipe_instance(first)
            .reject_remote_clients(true)
            .create_with_security_attributes_raw(
                address(profile, &sid),
                std::ptr::from_mut(&mut attrs).cast(),
            )
    }
}

pub(super) struct Listener(String, NamedPipeServer);

impl Listener {
    pub async fn bind(profile: &str) -> io::Result<Self> {
        Ok(Self(profile.into(), instance(profile, true)?))
    }

    pub async fn accept(&mut self) -> io::Result<NamedPipeServer> {
        loop {
            let result = self.1.connect().await;
            let pipe = std::mem::replace(&mut self.1, instance(&self.0, false)?);
            match result {
                // A client closed its handle before ConnectNamedPipe.
                Err(e) if e.raw_os_error() == Some(ERROR_NO_DATA as i32) => continue,
                other => return other.map(|()| pipe),
            }
        }
    }
}
