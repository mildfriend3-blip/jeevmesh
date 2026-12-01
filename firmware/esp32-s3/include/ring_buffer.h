#pragma once
#include <array>
#include <cstddef>

namespace jeevmesh {

template <typename T, std::size_t Capacity>
class StaticRingBuffer {
 public:
  void push(const T& item) {
    buffer_[head_] = item;
    head_ = (head_ + 1) % Capacity;
    if (count_ < Capacity) {
      ++count_;
    }
  }

  void clear() {
    head_ = 0;
    count_ = 0;
  }

  std::size_t size() const { return count_; }
  constexpr std::size_t capacity() const { return Capacity; }

  const T& at(std::size_t logicalIndex) const {
    const std::size_t start = (count_ == Capacity) ? head_ : 0;
    return buffer_[(start + logicalIndex) % Capacity];
  }

  bool empty() const { return count_ == 0; }

  const T& latest() const {
    const std::size_t idx = (head_ + Capacity - 1) % Capacity;
    return buffer_[idx];
  }

 private:
  std::array<T, Capacity> buffer_{};
  std::size_t head_ = 0;
  std::size_t count_ = 0;
};

}  // namespace jeevmesh
