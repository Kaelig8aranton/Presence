with open("src/components/EventDetailModal.tsx", "r") as f:
    lines = f.readlines()

del lines[1638] # deletes 1639

with open("src/components/EventDetailModal.tsx", "w") as f:
    f.writelines(lines)
