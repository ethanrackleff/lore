from more_itertools import partition, take


def limited_items():
    yield 0
    yield 1
    yield ''
    yield 2
    raise AssertionError('partition read past the requested items')


falses, trues = partition(None, limited_items())

assert take(1, trues) == [1]
assert take(2, falses) == [0, '']
assert take(1, trues) == [2]