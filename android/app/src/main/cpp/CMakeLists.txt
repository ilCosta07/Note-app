# Speech to text on the device: whisper.cpp (same version and same set-up as Registratore Lezioni,
# github.com/basoxxx/registratore-ai, used here with the author's permission).
cmake_minimum_required(VERSION 3.22)
project(note_whisper)
set(CMAKE_CXX_STANDARD 17)

include(FetchContent)
# whisper.cpp 1.7.6 (the commit Registratore Lezioni uses).
FetchContent_Declare(whisper
  URL https://github.com/ggml-org/whisper.cpp/archive/a8d002cfd879315632a579e73f0148d06959de36.tar.gz)

# ggml as shared libraries with the CPU code built in several variants (ARMv8.0, dotprod, fp16, i8mm):
# at start ggml loads the fastest one the phone's processor supports.
set(BUILD_SHARED_LIBS ON CACHE BOOL "" FORCE)
set(GGML_BACKEND_DL ON CACHE BOOL "" FORCE)
set(GGML_CPU_ALL_VARIANTS ON CACHE BOOL "" FORCE)
set(GGML_NATIVE OFF CACHE BOOL "" FORCE)
set(GGML_OPENMP OFF CACHE BOOL "" FORCE)
set(GGML_BUILD_TESTS OFF CACHE BOOL "" FORCE)
set(GGML_BUILD_EXAMPLES OFF CACHE BOOL "" FORCE)
set(WHISPER_BUILD_EXAMPLES OFF CACHE BOOL "" FORCE)
set(WHISPER_BUILD_TESTS OFF CACHE BOOL "" FORCE)
set(WHISPER_BUILD_SERVER OFF CACHE BOOL "" FORCE)
FetchContent_MakeAvailable(whisper)

add_library(whisper_jni SHARED whisper_jni.cpp)
target_link_libraries(whisper_jni whisper ggml log android)
target_compile_options(whisper_jni PRIVATE -O3)
