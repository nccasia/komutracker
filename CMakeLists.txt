cmake_minimum_required(VERSION 3.16)
project(komutracker VERSION 3.0.3 LANGUAGES C)

set(CMAKE_C_STANDARD 11)
set(CMAKE_C_STANDARD_REQUIRED ON)

find_package(CURL REQUIRED)
find_package(SQLite3 REQUIRED)
find_package(Threads REQUIRED)
include(GNUInstallDirs)

option(KOMUTRACKER_DEV_BUILD "Use the development branding and test configuration" OFF)
if(KOMUTRACKER_DEV_BUILD)
    set(KOMUTRACKER_NAME KomuTrackerDev)
    set(KOMUTRACKER_DISPLAY_NAME "KomuTracker Dev")
    set(KOMUTRACKER_SLUG komutracker-dev)
else()
    set(KOMUTRACKER_NAME KomuTracker)
    set(KOMUTRACKER_DISPLAY_NAME KomuTracker)
    set(KOMUTRACKER_SLUG komutracker)
endif()
set(KOMUTRACKER_APP_ID "com.komu.${KOMUTRACKER_NAME}")
set(KOMUTRACKER_LOGO "${CMAKE_CURRENT_SOURCE_DIR}/packaging/media/${KOMUTRACKER_SLUG}-logo.png")

set(KOMUTRACKER_COMMON_SOURCES
    src/config.c
    src/tracker.c
    src/afk.c
    src/http.c
    src/auth.c
    src/dirs.c
    src/instance.c
    src/event_store.c
)

if(WIN32)
    set(KOMUTRACKER_PLATFORM_SOURCES src/idle_windows.c src/window_windows.c)
elseif(APPLE)
    enable_language(OBJC)
    set(KOMUTRACKER_PLATFORM_SOURCES src/idle_macos.c src/window_macos.c)
else()
    find_package(PkgConfig REQUIRED)
    pkg_check_modules(GIO REQUIRED IMPORTED_TARGET gio-2.0)
    find_package(X11 REQUIRED)
    if(NOT X11_Xss_FOUND)
        message(FATAL_ERROR "XScreenSaver development files are required (libxss-dev)")
    endif()
    set(KOMUTRACKER_PLATFORM_SOURCES src/idle_linux.c src/window_linux.c)
endif()

function(configure_komutracker_target target)
    target_include_directories(${target} PRIVATE src)
    target_compile_definitions(${target} PRIVATE
        KOMUTRACKER_VERSION="${PROJECT_VERSION}"
        KOMUTRACKER_STATE_DIR="${KOMUTRACKER_SLUG}")
    if(KOMUTRACKER_DEV_BUILD)
        target_compile_definitions(${target} PRIVATE KOMUTRACKER_DEV_BUILD)
    endif()
    target_include_directories(${target} PRIVATE ${SQLite3_INCLUDE_DIRS})
    target_link_libraries(${target} PRIVATE CURL::libcurl Threads::Threads ${SQLite3_LIBRARIES})

    if(WIN32)
        target_link_libraries(${target} PRIVATE ws2_32 bcrypt shell32)
    elseif(APPLE)
        find_library(APPLICATION_SERVICES ApplicationServices REQUIRED)
        target_link_libraries(${target} PRIVATE ${APPLICATION_SERVICES})
    else()
        target_include_directories(${target} PRIVATE ${X11_INCLUDE_DIR})
        target_link_libraries(${target} PRIVATE ${X11_LIBRARIES} ${X11_Xss_LIB} PkgConfig::GIO)
    endif()
endfunction()

# Preserve the command-line client for diagnostics and automation.
add_executable(komutracker
    src/main.c
    ${KOMUTRACKER_COMMON_SOURCES}
    ${KOMUTRACKER_PLATFORM_SOURCES}
)
configure_komutracker_target(komutracker)
if(WIN32)
    set_target_properties(komutracker PROPERTIES OUTPUT_NAME "${KOMUTRACKER_SLUG}-cli")
else()
    set_target_properties(komutracker PROPERTIES OUTPUT_NAME "${KOMUTRACKER_SLUG}")
endif()

# Desktop/tray application. It deliberately has no normal application window.
if(WIN32)
    set(KOMUTRACKER_WINDOWS_ICON "${CMAKE_CURRENT_BINARY_DIR}/KomuTracker.ico")
    configure_file("packaging/windows/${KOMUTRACKER_NAME}.ico" "${KOMUTRACKER_WINDOWS_ICON}" COPYONLY)
    set(KOMUTRACKER_WINDOWS_RC "${CMAKE_CURRENT_BINARY_DIR}/KomuTracker.rc")
    configure_file(packaging/windows/KomuTracker.rc.in "${KOMUTRACKER_WINDOWS_RC}" @ONLY)
    set_source_files_properties("${KOMUTRACKER_WINDOWS_RC}" PROPERTIES OBJECT_DEPENDS "${KOMUTRACKER_WINDOWS_ICON}")
    add_executable(komutracker_desktop WIN32
        src/desktop.c
        src/tray_windows.c
        "${KOMUTRACKER_WINDOWS_RC}"
        ${KOMUTRACKER_COMMON_SOURCES}
        ${KOMUTRACKER_PLATFORM_SOURCES}
    )
    configure_komutracker_target(komutracker_desktop)
    set_target_properties(komutracker_desktop PROPERTIES OUTPUT_NAME "${KOMUTRACKER_NAME}")
    install(TARGETS komutracker_desktop komutracker RUNTIME DESTINATION .)

    if(MSVC)
        set(CMAKE_INSTALL_SYSTEM_RUNTIME_DESTINATION .)
        include(InstallRequiredSystemLibraries)
    endif()

    set(windows_runtime_dirs "")
    if(VCPKG_INSTALLED_DIR AND VCPKG_TARGET_TRIPLET)
        set(windows_runtime_dirs "${VCPKG_INSTALLED_DIR}/${VCPKG_TARGET_TRIPLET}/$<$<CONFIG:Debug>:debug/>bin")
    endif()
    # Inspect both executables at install time so CPack includes transitive DLLs
    # under the same names Windows uses to load them.
    string(CONFIGURE [=[
        set(runtime_dirs "@windows_runtime_dirs@")
        file(GET_RUNTIME_DEPENDENCIES
            EXECUTABLES "$<TARGET_FILE:komutracker_desktop>" "$<TARGET_FILE:komutracker>"
            DIRECTORIES "${CMAKE_INSTALL_PREFIX}" ${runtime_dirs}
            RESOLVED_DEPENDENCIES_VAR runtime_dlls
            PRE_EXCLUDE_REGEXES "^api-ms-win-" "^ext-ms-"
            POST_EXCLUDE_REGEXES "[/\\\\][Ss][Yy][Ss][Tt][Ee][Mm]32[/\\\\]" "[/\\\\][Ss][Yy][Ss][Ww][Oo][Ww]64[/\\\\]"
        )
        if(runtime_dlls)
            file(INSTALL DESTINATION "${CMAKE_INSTALL_PREFIX}" TYPE FILE FILES ${runtime_dlls})
        endif()
    ]=] install_runtime_dlls @ONLY)
    install(CODE "${install_runtime_dlls}")
elseif(APPLE)
    configure_file(packaging/macos/Info.plist.in "${CMAKE_CURRENT_BINARY_DIR}/Info.plist" @ONLY)
    configure_file("${KOMUTRACKER_LOGO}" "${CMAKE_CURRENT_BINARY_DIR}/logo_tray.png" COPYONLY)
    configure_file("packaging/macos/${KOMUTRACKER_NAME}.icns" "${CMAKE_CURRENT_BINARY_DIR}/KomuTracker.icns" COPYONLY)
    set(MACOS_RESOURCES
        "${CMAKE_CURRENT_BINARY_DIR}/logo_tray.png"
        "${CMAKE_CURRENT_BINARY_DIR}/KomuTracker.icns"
    )
    set_source_files_properties(${MACOS_RESOURCES} PROPERTIES
        MACOSX_PACKAGE_LOCATION Resources)
    add_executable(komutracker_desktop MACOSX_BUNDLE
        src/desktop.c
        src/desktop_entry.c
        src/tray_macos.m
        ${KOMUTRACKER_COMMON_SOURCES}
        ${KOMUTRACKER_PLATFORM_SOURCES}
        ${MACOS_RESOURCES}
    )
    configure_komutracker_target(komutracker_desktop)
    find_library(COCOA Cocoa REQUIRED)
    target_link_libraries(komutracker_desktop PRIVATE ${COCOA})
    set_target_properties(komutracker_desktop PROPERTIES
        OUTPUT_NAME "${KOMUTRACKER_NAME}"
        MACOSX_BUNDLE_INFO_PLIST ${CMAKE_CURRENT_BINARY_DIR}/Info.plist
        MACOSX_BUNDLE_BUNDLE_NAME "${KOMUTRACKER_DISPLAY_NAME}"
        MACOSX_BUNDLE_GUI_IDENTIFIER "${KOMUTRACKER_APP_ID}"
        MACOSX_BUNDLE_ICON_FILE "KomuTracker.icns"
    )
    add_custom_command(TARGET komutracker_desktop POST_BUILD
        COMMAND /usr/bin/xattr -cr $<TARGET_BUNDLE_DIR:komutracker_desktop>
        COMMAND codesign --force --deep --sign - $<TARGET_BUNDLE_DIR:komutracker_desktop>
        COMMENT "Applying an ad-hoc signature to the macOS app bundle")
    install(TARGETS komutracker_desktop BUNDLE DESTINATION .)
else()
    pkg_check_modules(GTK3 REQUIRED IMPORTED_TARGET gtk+-3.0)
    pkg_check_modules(APPINDICATOR QUIET IMPORTED_TARGET ayatana-appindicator3-0.1)
    if(APPINDICATOR_FOUND)
        set(APPINDICATOR_TARGET PkgConfig::APPINDICATOR)
        set(APPINDICATOR_DEFINITION KOMUTRACKER_USE_AYATANA=1)
    else()
        pkg_check_modules(APPINDICATOR REQUIRED IMPORTED_TARGET appindicator3-0.1)
        set(APPINDICATOR_TARGET PkgConfig::APPINDICATOR)
    endif()

    set(KOMUTRACKER_TRAY_ICON_FILE "${KOMUTRACKER_SLUG}-tray.png")
    set(KOMUTRACKER_TRAY_BUILD_ICON "${CMAKE_CURRENT_BINARY_DIR}/${KOMUTRACKER_TRAY_ICON_FILE}")
    configure_file("${KOMUTRACKER_LOGO}" "${KOMUTRACKER_TRAY_BUILD_ICON}" COPYONLY)
    file(RELATIVE_PATH KOMUTRACKER_TRAY_INSTALLED_ICON "${CMAKE_INSTALL_FULL_BINDIR}"
        "${CMAKE_INSTALL_FULL_DATADIR}/pixmaps/${KOMUTRACKER_TRAY_ICON_FILE}")
    configure_file(packaging/linux/com.komu.KomuTracker.desktop.in
        "${CMAKE_CURRENT_BINARY_DIR}/${KOMUTRACKER_APP_ID}.desktop" @ONLY)

    add_executable(komutracker_desktop
        src/desktop.c
        src/desktop_entry.c
        src/tray_linux.c
        ${KOMUTRACKER_COMMON_SOURCES}
        ${KOMUTRACKER_PLATFORM_SOURCES}
    )
    configure_komutracker_target(komutracker_desktop)
    target_compile_definitions(komutracker_desktop PRIVATE
        ${APPINDICATOR_DEFINITION}
        KOMUTRACKER_INDICATOR_ID="${KOMUTRACKER_SLUG}"
        KOMUTRACKER_TRAY_BUILD_ICON="${KOMUTRACKER_TRAY_BUILD_ICON}"
        KOMUTRACKER_TRAY_INSTALLED_ICON="${KOMUTRACKER_TRAY_INSTALLED_ICON}"
    )
    target_link_libraries(komutracker_desktop PRIVATE PkgConfig::GTK3 ${APPINDICATOR_TARGET})
    set_target_properties(komutracker_desktop PROPERTIES OUTPUT_NAME "${KOMUTRACKER_SLUG}-desktop")

    install(TARGETS komutracker_desktop komutracker RUNTIME DESTINATION ${CMAKE_INSTALL_BINDIR})
    install(FILES "${CMAKE_CURRENT_BINARY_DIR}/${KOMUTRACKER_APP_ID}.desktop"
            DESTINATION ${CMAKE_INSTALL_DATADIR}/applications)
    install(FILES "${KOMUTRACKER_LOGO}"
            DESTINATION ${CMAKE_INSTALL_DATADIR}/pixmaps
            RENAME "${KOMUTRACKER_APP_ID}.png")
    install(FILES "${KOMUTRACKER_TRAY_BUILD_ICON}" DESTINATION ${CMAKE_INSTALL_DATADIR}/pixmaps)
endif()

include(CTest)
if(BUILD_TESTING)
    function(enable_test_assertions target)
        if(MSVC)
            target_compile_options(${target} PRIVATE /UNDEBUG)
        else()
            target_compile_options(${target} PRIVATE -UNDEBUG)
        endif()
    endfunction()

    add_executable(afk-state-tests tests/test_state.c src/afk.c)
    target_include_directories(afk-state-tests PRIVATE src)
    enable_test_assertions(afk-state-tests)
    add_test(NAME afk-state-tests COMMAND afk-state-tests)

    add_executable(auth-tests tests/test_auth.c src/http.c src/auth.c src/dirs.c)
    target_include_directories(auth-tests PRIVATE src)
    target_link_libraries(auth-tests PRIVATE CURL::libcurl)
    enable_test_assertions(auth-tests)
    if(WIN32)
        target_link_libraries(auth-tests PRIVATE bcrypt shell32)
    endif()
    add_test(NAME auth-tests COMMAND auth-tests)

    add_executable(window-tests tests/test_window.c src/http.c)
    target_include_directories(window-tests PRIVATE src)
    target_link_libraries(window-tests PRIVATE CURL::libcurl)
    enable_test_assertions(window-tests)
    add_test(NAME window-tests COMMAND window-tests)

    add_executable(event-store-tests tests/test_event_store.c src/event_store.c)
    target_include_directories(event-store-tests PRIVATE src ${SQLite3_INCLUDE_DIRS})
    target_link_libraries(event-store-tests PRIVATE ${SQLite3_LIBRARIES})
    enable_test_assertions(event-store-tests)
    add_test(NAME event-store-tests COMMAND event-store-tests)
endif()

if(WIN32)
    set(CPACK_GENERATOR ZIP)
    set(CPACK_PACKAGE_FILE_NAME "${KOMUTRACKER_NAME}-${PROJECT_VERSION}-windows-x64")
elseif(APPLE)
    set(CPACK_GENERATOR DragNDrop)
    set(CPACK_PACKAGE_FILE_NAME "${KOMUTRACKER_NAME}-${PROJECT_VERSION}-macOS")
else()
    set(CPACK_GENERATOR DEB)
    set(CPACK_PACKAGE_FILE_NAME "${KOMUTRACKER_SLUG}-${PROJECT_VERSION}-ubuntu-amd64")
    set(CPACK_DEBIAN_PACKAGE_NAME "${KOMUTRACKER_SLUG}")
    set(CPACK_DEBIAN_PACKAGE_MAINTAINER "Komu")
    set(CPACK_DEBIAN_PACKAGE_SECTION utils)
    set(CPACK_DEBIAN_PACKAGE_DEPENDS
        "libc6, libcurl4, libglib2.0-0, libsqlite3-0, libx11-6, libxss1, libgtk-3-0, libayatana-appindicator3-1")
    set(CPACK_PACKAGING_INSTALL_PREFIX "/usr")
endif()
set(CPACK_PACKAGE_NAME "${KOMUTRACKER_NAME}")
set(CPACK_PACKAGE_VENDOR "Komu")
set(CPACK_PACKAGE_VERSION ${PROJECT_VERSION})
set(CPACK_PACKAGE_DESCRIPTION_SUMMARY "Native active and AFK time tracker")
include(CPack)
